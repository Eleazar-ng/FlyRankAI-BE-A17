import express from 'express';
import z, { success } from 'zod';
import 'dotenv/config';
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { validateBody } from './middleware/validate.js';
import { outputSchema } from './src/llm/schema.js';
import { client } from './src/llm/openai.js';

const app = express();
app.use(express.json());

const port = 5000;

const messageSchema = z.object({
  // firstName: z.string().min(3, 'Firstname must be at least 3 characters long').max(100),
  // lastName: z.string().min(3, 'Lastname must be at least 3 characters long').max(100),
  // email: z.email('Invalid email').max(100),
  message: z.string().min(3, 'Message must be at least 3 characters long').max(2000),
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load the versioned system prompt from disk once at startup
const systemPromptPath = path.join(__dirname, "prompts", "message-triage-v1.md");
const systemPrompt = fs.readFileSync(systemPromptPath, "utf-8");

app.post('/messages', validateBody(messageSchema), async (req, res) => {
  try {
    const {message} = req.body;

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

    const response = await client.chat.completions.create({
      model: process.env.LLM_MODEL,
      temperature: 0.2, // Low temperature for deterministic classification
      messages: [
        {
          role: "system",
          content: systemPrompt,
        },
        {
          role: "user", // User data kept strictly separate from system instructions
          content: message,
        },
      ],
    });

    const rawData = response.choices[0].message.content;

    const validated = outputSchema.safeParse(JSON.parse(rawData))

    return res.status(200).json(validated)

  } catch (error) {
    console.log("Error processing request:", error);
    return res.status(500).json({
      "success": false,
      "error": "Internal Server Error",
      "message": error.message
    });
  }  
});

app.listen(port, () => {
  console.log(`App listening on port ${port}`);
});