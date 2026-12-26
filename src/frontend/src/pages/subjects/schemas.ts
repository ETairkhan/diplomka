import { z } from "zod";

export const newSubjectSchema = z.object({
    name: z.string().trim().min(1, "errors.required").max(100, "errors.tooLong"),
});

export type NewSubject = z.infer<typeof newSubjectSchema>;
