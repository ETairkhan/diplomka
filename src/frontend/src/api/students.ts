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

export type Student = z.infer<typeof studentsResponse>[number];

export async function getStudents(): Promise<Student[]> {
    return studentsResponse.parse(await request<unknown>("/students"));
}
