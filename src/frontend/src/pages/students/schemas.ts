import { z } from "zod";
import { isAdult } from "@/lib/dates";

const EARLIEST_BIRTH = "1900-01-01";

const email = z.email("errors.email").max(254, "errors.tooLong");
// The server allows 200 bytes, and a Cyrillic letter takes two.
const name = z.string().trim().max(100, "errors.tooLong");
const required = z.string().min(1, "errors.required");

function isBirthDate(date: string): boolean {
    return date >= EARLIEST_BIRTH && new Date(date) <= new Date();
}

// While a year is being typed the browser sends 0002 or 0201, and that is not an adult.
export function needsParent(birthDate: string): boolean {
    return !isBirthDate(birthDate) || !isAdult(birthDate);
}

export const newStudentSchema = z
    .object({
        full_name: name.min(1, "errors.required"),
        birth_date: z.string().refine(isBirthDate, "errors.birthDate"),
        email,
        teacher_id: required,
        subject_id: required,
        teaching_language: z.enum(["en", "ru"]),
        parent_name: name,
        parent_email: z.string(),
    })
    .refine((form) => !needsParent(form.birth_date) || form.parent_name, {
        path: ["parent_name"],
        error: "errors.required",
    })
    .refine((form) => !needsParent(form.birth_date) || email.safeParse(form.parent_email).success, {
        path: ["parent_email"],
        error: "errors.email",
    })
    .refine(
        (form) =>
            !needsParent(form.birth_date) ||
            form.parent_email.toLowerCase() !== form.email.toLowerCase(),
        { path: ["parent_email"], error: "students.sameEmail" }
    );

export type NewStudent = z.infer<typeof newStudentSchema>;
