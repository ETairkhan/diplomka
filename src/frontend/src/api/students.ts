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
    })
);

export type Student = z.infer<typeof studentsResponse>[number];

export async function getStudents(): Promise<Student[]> {
    return studentsResponse.parse(await request<unknown>("/students"));
}
