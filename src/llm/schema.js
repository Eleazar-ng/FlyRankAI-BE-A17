import z from "zod";

export const messageSchema = z.object({
  message: z.string().min(3, 'Message must be at least 3 characters long').max(2000),
});

export const outputSchema = z.object({
  category: z.enum(['billing', 'bug', 'feature', 'other']),
  confidence: z.number().min(0.0).max(1.0),
  urgency: z.enum(['low', 'normal', 'high']),
  message: z.string().min(3).max(2000),
  reason: z.string().min(3).max(500),
});