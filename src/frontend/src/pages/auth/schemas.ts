import { z } from "zod";

const password = z
    .string()
    .min(8, "errors.passwordShort")
    .max(72, "errors.passwordLong")
    .regex(/[a-zа-яё]/i, "errors.passwordWeak")
    .regex(/[0-9]/, "errors.passwordWeak");

const name = z.string().trim().min(1, "errors.required").max(200, "errors.tooLong");

export const loginSchema = z.object({
    email: z.email("errors.email"),
    password: z.string().min(1, "errors.required"),
});

export const registerSchema = z.object({
    organization_name: name,
    full_name: name,
    email: z.email("errors.email").max(254, "errors.tooLong"),
    password,
});

export const inviteSchema = z.object({
    password,
    report_language: z.enum(["ru", "en"]),
});

export type LoginForm = z.infer<typeof loginSchema>;
export type RegisterForm = z.infer<typeof registerSchema>;
export type InviteForm = z.infer<typeof inviteSchema>;
