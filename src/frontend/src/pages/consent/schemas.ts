import { z } from "zod";

export const consentSchema = z.object({
    processing: z.boolean().refine((agreed) => agreed, "consent.required"),
    training: z.boolean(),
});

export type ConsentChoice = z.infer<typeof consentSchema>;
