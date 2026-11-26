import express from 'express';
import 'dotenv/config';
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { validateBody } from './middleware/validate.js';
import { messageSchema } from './src/llm/schema.js';
import { client, isTimeoutError } from './src/llm/openai.js';
import { parseJson, validateOutput, logToQuarantine, fallback, isRetryableApiError, parseRetryAfterMs, sleep, emitCallCostLog } from './utils.js';
import { APIError } from 'openai';

const app = express();
app.use(express.json());

const port = 5000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load the versioned system prompt from disk once at startup
const PROMPT_VERSION = "message-triage-v1";
const systemPromptPath = path.join(__dirname, "prompts", `${PROMPT_VERSION}.md`);
const systemPrompt = fs.readFileSync(systemPromptPath, "utf-8");
const MAX_BACKOFF_RETRIES = 3;

const chatCompletionWithRetry = async (messages, telemetry) => {
  for (let retryIndex = 0; ; retryIndex++) {
    try {
      const response = await client.chat.completions.create({
        model: process.env.LLM_MODEL,
        temperature: 0.2, // Low temperature for deterministic classification
        messages
      });

      const usage = response.usage ?? {};
      telemetry.inputTokens += usage.prompt_tokens ?? 0;
      telemetry.outputTokens += usage.completion_tokens ?? 0;
      
      return response;
    } catch (error) {
      if (!isRetryableApiError(error) || retryIndex >= MAX_BACKOFF_RETRIES) {
        throw error;
      } 

      const status = error?.status ?? error?.response?.status;
      const retryAfterMs = status === 429 ? parseRetryAfterMs(error?.headers) : null;
      const jitterMs = Math.floor(Math.random() * 250) + 50;
      const exponentialMs = 1000 * 2 ** retryIndex + jitterMs;
      const delayMs = retryAfterMs !== null ? retryAfterMs + jitterMs : exponentialMs;
      await sleep(delayMs);
    }
  }
}

app.post('/messages', validateBody(messageSchema), async (req, res) => {
  const {message} = req.body;

  const startedAt = Date.now();
  const telemetry = { inputTokens: 0, outputTokens: 0 };

  let parsedData = null;
  let rawData = "";
  let lastValidationError = "";
  let repaired = false;

  // Mock response that doesnt run any LLM calls
  if(process.env.LLM_ENABLED == "false"){
    const durationMs = Date.now() - startedAt;
    emitCallCostLog({ durationMs, repaired, telemetry, status: 200 });
    const validated = fallback(message)
    return res.status(200).json(validated)
  }

  try {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        let messages = [
          { role: "system", content: systemPrompt, },
          { role: "user", content: message,},
        ]

        if (attempt === 2) {
          repaired = true;
          messages.push({ role: "assistant", content: rawData,});
          messages.push({ role: "user", content: `Your previous answer was rejected for this reason: ${lastValidationError}. Return only corrected JSON matching the schema.`,});
        }

        const response = await chatCompletionWithRetry(messages, telemetry);
        rawData = response.choices[0]?.message?.content ?? "";

        const jsonOutput = parseJson(rawData)
        const validatedOutput = validateOutput(jsonOutput)

        if(validatedOutput.success){
          parsedData = validatedOutput.data;
          break;
        }

        lastValidationError = JSON.stringify(validatedOutput.error.format());
      } catch (error) {
        if(isTimeoutError(error)){
          throw error;
        }
        if (error instanceof APIError && !isRetryableApiError(error)) {
          throw error;
        }
        lastValidationError = `Parsing or call failure: ${error.message}`;
      }
    }
  } catch (error) {
    const durationMs = Date.now() - startedAt;

    if (isTimeoutError(error)) {
      emitCallCostLog({ durationMs, repaired, telemetry, status: 504 });
      return res.status(504).json({
        success: false,
        error: "Gateway Timeout",
        message: `Model request exceeded 30000ms timeout.`,
      });
    }

    const status = error?.status ?? error?.response?.status;
    if (status === 400 || status === 401 || status === 403) {
      emitCallCostLog({ durationMs, repaired, telemetry, status });
      return res.status(status).json({
        success: false,
        error: "Provider Request Rejected",
        message: "Upstream LLM request was rejected due to invalid input or credentials.",
      });
    }

    emitCallCostLog({ durationMs, repaired, telemetry, status: 502 });
    return res.status(502).json({
      success: false,
      error: "Bad Gateway",
      message: "Upstream LLM provider failed after retry policy exhausted.",
    });
  }

  const durationMs = Date.now() - startedAt;

  if (!parsedData) {
    await logToQuarantine({
      inputMessage: message,
      rawOutput: rawData,
      errorDetails: lastValidationError,
    });

    emitCallCostLog({ durationMs, repaired, telemetry, status: 422 });
    return res.status(422).json({
      success: false,
      error: "Unprocessable Entity",
      message: "Model output failed schema validation after repair attempt.",
    });
  }

  emitCallCostLog({ durationMs, repaired, telemetry, status: 200 });
  return res.status(200).json({
    success: true,
    data: parsedData,
  });

});

app.listen(port, () => {
  console.log(`App listening on port ${port}`);
});