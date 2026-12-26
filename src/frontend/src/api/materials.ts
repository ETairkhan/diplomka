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

function createForm(file: File, language: "en" | "ru"): FormData {
    const form = new FormData();
    form.append("file", file);
    form.append("teaching_language", language);
    return form;
}

export async function uploadMaterial(
    subjectId: string,
    file: File,
    language: "en" | "ru",
    onProgress: (percent: number) => void
): Promise<void> {
    const body = createForm(file, language);
    await request(`/subjects/${subjectId}/materials`, { method: "POST", body }, onProgress);
}

export async function replaceMaterial(
    materialId: string,
    file: File,
    language: "en" | "ru",
    onProgress: (percent: number) => void
): Promise<void> {
    const body = createForm(file, language);
    await request(`/materials/${materialId}`, { method: "PUT", body }, onProgress);
}
