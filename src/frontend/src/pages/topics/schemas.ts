import { z } from "zod";

// The server allows 200 and 2000 bytes, and a Cyrillic letter takes two of them.
export const topicSchema = z.object({
    name: z.string().trim().min(1, "errors.required").max(100, "errors.tooLong"),
    description: z.string().trim().max(1000, "errors.tooLong"),
});

export type TopicValues = z.infer<typeof topicSchema>;
