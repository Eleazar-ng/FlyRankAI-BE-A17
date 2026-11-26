import path from "path";
import fsPromises from "fs/promises";
import { fileURLToPath } from "url";
import { outputSchema } from "./src/llm/schema.js";
import { isTimeoutError } from "./src/llm/openai.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PROMPT_VERSION = "message-triage-v1";

export const parseJson = (rawData) => {
  let cleaned = rawData.trim();
  
  // 1. Strip markdown code fences if present 
  cleaned = cleaned.replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/, "$1");
  
  // 2. Locate the first '{' and last '}' to handle any conversational prefix/suffix text
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.substring(firstBrace, lastBrace + 1);
  }

  return JSON.parse(cleaned);
}


export const validateOutput = (jsonOutput) => {
  return outputSchema.safeParse(jsonOutput);
}

export const logToQuarantine = async ({ inputMessage, rawOutput, errorDetails }) => {
  try {
    const logDir = path.join(__dirname, "logs");
    const logPath = path.join(logDir, "quarantine.jsonl");
    await fsPromises.mkdir(logDir, { recursive: true });
    
    const entry = JSON.stringify({
      timestamp: new Date().toISOString(),
      promptVersion: PROMPT_VERSION,
      inputMessage,
      rawOutput,
      error: errorDetails,
    }) + "\n";
    
    await fsPromises.appendFile(logPath, entry, "utf-8");
  } catch (logErr) {
    console.error("Failed to write to quarantine log:", logErr);
  }
}

// export const isLlmEnabled = () => {
//   return process.env.LLM_ENABLED !== "false";
// }

export const fallback = (message) => {
  const data = {
    category:"billing",
    urgency:"normal",
    confidence:0.8,
    message,
    reason:"lorem ipsum dolor set amet."
  }
  
  return outputSchema.safeParse(data)
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function parseRetryAfterMs(headers) {
  if (!headers) return null;
  const rawHeader =
    typeof headers.get === "function"
      ? headers.get("retry-after")
      : headers["retry-after"] ?? headers["Retry-After"];
  if (!rawHeader) return null;

  const seconds = Number(rawHeader);
  if (!Number.isNaN(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }

  const retryDateMs = Date.parse(rawHeader);
  if (!Number.isNaN(retryDateMs)) {
    return Math.max(0, retryDateMs - Date.now());
  }

  return null;
}

export function isRetryableApiError(err) {
  if (isTimeoutError(err)) return true;

  const status = err?.status ?? err?.response?.status;
  if (typeof status !== "number") return false;

  if (status === 400 || status === 401 || status === 403) return false;
  if (status === 429) return true;
  if (status >= 500 && status <= 599) return true;

  return false;
}

export function emitCallCostLog({ durationMs, repaired, telemetry, status }) {
  console.log(
    JSON.stringify({
      event: "llm_call_summary",
      promptVersion: PROMPT_VERSION,
      model: process.env.LLM_MODEL,
      inputTokens: telemetry.inputTokens,
      outputTokens: telemetry.outputTokens,
      durationMs,
      repaired,
      status,
    })
  );
}