import { expect, test } from "vitest";
import { loginSchema, registerSchema } from "@/pages/auth/schemas";

const good = {
    organization_name: "Bilim",
    full_name: "Алия Нурланова",
    email: "a@test.kz",
    password: "parol2024",
};

test("wrong email is rejected", () => {
    expect(loginSchema.safeParse({ email: "abc", password: "1" }).success).toBe(false);
});

test("good registration passes", () => {
    expect(registerSchema.safeParse(good).success).toBe(true);
});

test("password needs letters and digits", () => {
    expect(registerSchema.safeParse({ ...good, password: "parolparol" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...good, password: "12345678" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...good, password: "abc123" }).success).toBe(false);
});

test("organization name cannot be only spaces", () => {
    expect(registerSchema.safeParse({ ...good, organization_name: "   " }).success).toBe(false);
});
