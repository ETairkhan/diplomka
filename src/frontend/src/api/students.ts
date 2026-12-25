import { z } from "zod";
import { request } from "./client";

const studentsResponse = z.array(
    z.object({
        id: z.string(),
        full_name: z.string(),
    })
);

export type Student = z.infer<typeof studentsResponse>[number];

export async function getStudents(): Promise<Student[]> {
    return studentsResponse.parse(await request<unknown>("/students"));
}
