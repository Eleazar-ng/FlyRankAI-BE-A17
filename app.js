import express from 'express';
import z from 'zod';
import 'dotenv/config';
import { validateBody } from './middleware/validate.js';
import { outputSchema } from './src/llm/schema.js';

const app = express();
app.use(express.json());

const port = 5000;

const messageSchema = z.object({
  // firstName: z.string().min(3, 'Firstname must be at least 3 characters long').max(100),
  // lastName: z.string().min(3, 'Lastname must be at least 3 characters long').max(100),
  // email: z.email('Invalid email').max(100),
  message: z.string().min(3, 'Message must be at least 3 characters long').max(2000),
});

app.post('/messages', validateBody(messageSchema), (req, res) => {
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
  return res.status(200).json({})
});

app.listen(port, () => {
  console.log(`App listening on port ${port}`);
});