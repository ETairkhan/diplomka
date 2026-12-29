import { z } from "zod";
import { request } from "./client";

const consentStatus = z.enum(["given", "revoked", "missing"]);

const studentsResponse = z.array(
    z.object({
        id: z.string(),
        full_name: z.string(),
        birth_date: z.string(),
        subjects: z.array(
            z.object({
                id: z.string(),
                name: z.string(),
                teaching_language: z.enum(["en", "ru"]),
                // A lesson is uploaded for an enrollment. The server does not send its id yet.
                enrollment_id: z.string().optional(),
            })
        ),
        consent_status: z.object({
            processing: consentStatus,
            training: consentStatus,
        }),
        // Empty until the student has a lesson with a report.
        average_index: z.number().nullish(),
        red_topics: z.number().nullish(),
        last_lesson_date: z.string().nullish(),
    })
);

const createdResponse = z.object({ id: z.string() });

export type Student = z.infer<typeof studentsResponse>[number];

export type Enrollment = {
    student_id: string;
    teacher_id: string;
    subject_id: string;
    teaching_language: "en" | "ru";
};

export async function getStudents(): Promise<Student[]> {
    return studentsResponse.parse(await request<unknown>("/students"));
}

export async function createStudent(full_name: string, birth_date: string): Promise<string> {
    const student = await request<unknown>("/students", {
        method: "POST",
        body: JSON.stringify({ full_name, birth_date }),
    });
    return createdResponse.parse(student).id;
}

export async function enrollStudent(input: Enrollment): Promise<void> {
    await request<unknown>("/enrollments", { method: "POST", body: JSON.stringify(input) });
}
