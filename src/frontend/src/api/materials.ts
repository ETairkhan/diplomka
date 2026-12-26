import { z } from "zod";
import { request } from "./client";

const materialsResponse = z.array(
    z.object({
        id: z.string(),
        file_name: z.string(),
        size_bytes: z.number(),
        status: z.enum(["uploaded", "processing", "ready", "failed", "replaced"]),
        created_at: z.string(),
    })
);

export type Material = z.infer<typeof materialsResponse>[number];

export async function getMaterials(subjectId: string): Promise<Material[]> {
    return materialsResponse.parse(await request<unknown>(`/subjects/${subjectId}/materials`));
}

export async function uploadMaterial(
    subjectId: string,
    file: File,
    language: "en" | "ru",
    onProgress: (percent: number) => void
): Promise<void> {
    const body = new FormData();
    body.append("file", file);
    body.append("teaching_language", language);
    await request(`/subjects/${subjectId}/materials`, { method: "POST", body }, onProgress);
}
