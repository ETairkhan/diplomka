import { z } from "zod";
import { request } from "./client";

const subjectsResponse = z.array(z.object({ id: z.string(), name: z.string() }));

export type Subject = z.infer<typeof subjectsResponse>[number];

export async function getSubjects(): Promise<Subject[]> {
    return subjectsResponse.parse(await request<unknown>("/subjects"));
}
