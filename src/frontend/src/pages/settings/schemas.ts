import { z } from "zod";

export const profileSchema = z.object({
    full_name: z.string().trim().min(1, "errors.required").max(100, "errors.tooLong"),
    report_language: z.enum(["ru", "en"]),
});

export type Profile = z.infer<typeof profileSchema>;
