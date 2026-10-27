import OpenAI from "openai";

export const client = new OpenAI({
  baseURL: process.env.LLM_BASE_URL, // OpenRouter: https://openrouter.ai/api/v1
  apiKey: process.env.LLM_API_KEY, // Ollama: http://localhost:11434/v1/
});

