import express from 'express';
import 'dotenv/config';
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { validateBody } from './middleware/validate.js';
import { messageSchema } from './src/llm/schema.js';
import { client } from './src/llm/openai.js';
import { parseJson, validateOutput, logToQuarantine } from './utils.js';

const app = express();
app.use(express.json());

const port = 5000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load the versioned system prompt from disk once at startup
const PROMPT_VERSION = "message-triage-v1";
const systemPromptPath = path.join(__dirname, "prompts", `${PROMPT_VERSION}.md`);
const systemPrompt = fs.readFileSync(systemPromptPath, "utf-8");

app.post('/messages', validateBody(messageSchema), async (req, res) => {
  const {message} = req.body;

  let attempt = 1;
  let parsedData = null;
  let rawData = "";
  let lastValidationError = "";

  // Mock response that doesnt run any LLM calls
  if(process.env.LLM_STUB == "1"){
    const data = {
      category:"billing",
      urgency:"normal",
      confidence:0.8,
      message,
      reason:"lorem ipsum dolor set amet."
    }
    
    const validated = outputSchema.safeParse(data)
    
    return res.status(200).json(validated)
  }

  while(attempt <= 2) {
    try {  
      let messages = [
        {
          role: "system",
          content: systemPrompt,
        },
        {
          role: "user", // User data kept strictly separate from system instructions
          content: message,
        },
      ]

      if (attempt === 2) {
        messages.push({
          role: "assistant",
          content: rawData,
        });
        messages.push({
          role: "user",
          content: `Your previous answer was rejected for this reason: ${lastValidationError}. Return only corrected JSON matching the schema.`,
        });
      }

      const response = await client.chat.completions.create({
        model: process.env.LLM_MODEL,
        temperature: 0.2, // Low temperature for deterministic classification
        messages
      });

      rawData = response.choices[0].message.content;

      const jsonOutput = parseJson(rawData)
      const validatedOutput = validateOutput(jsonOutput)

      if(validatedOutput.success){
        parsedData = validatedOutput.data;
        break;
      }else {
        lastValidationError = JSON.stringify(validatedOutput.data.format());
      }
    } catch (error) {
      lastValidationError = `Parsing Exception: ${error.message}`;
    } 
    attempt++;
  }

  if (!parsedData) {
    await logToQuarantine({
      inputMessage: message,
      rawOutput: rawData,
      errorDetails: lastValidationError,
    });

    return res.status(422).json({
      success: false,
      error: "Unprocessable Entity",
      message: "Model output failed schema validation after repair attempt.",
    });
  }

  return res.status(200).json({
    success: true,
    data: parsedData,
  });
});

app.listen(port, () => {
  console.log(`App listening on port ${port}`);
});