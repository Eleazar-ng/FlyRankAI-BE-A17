import path from "path";
import fsPromises from "fs/promises";
import { fileURLToPath } from "url";
import { outputSchema } from "./src/llm/schema.js";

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