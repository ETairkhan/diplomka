import { z } from "zod";
import { request } from "./client";

const subjectResponse = z.object({ id: z.string(), name: z.string() });

export type Subject = z.infer<typeof subjectResponse>;

export async function getSubjects(): Promise<Subject[]> {
    return z.array(subjectResponse).parse(await request<unknown>("/subjects"));
}

export async function createSubject(name: string): Promise<Subject> {
    const subject = await request<unknown>("/subjects", {
        method: "POST",
        body: JSON.stringify({ name }),
    });
    return subjectResponse.parse(subject);
}
