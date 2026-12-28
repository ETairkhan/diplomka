import { delay, http, HttpResponse } from "msw";
import { API_URL } from "@/api/client";
import type { Material } from "@/api/materials";
import { listOf, notFound } from "./subjects";
import { createTopics, topics } from "./topics";

type StoredMaterial = Material & { subject_id: string };

const materials: StoredMaterial[] = [
    createMaterial("1", "1", "Unit 5 — Travel.pdf", 4_404_019, "2026-12-02T09:00:00Z"),
    createMaterial("2", "1", "Grammar — Past tenses.pptx", 9_332_326, "2026-12-02T09:10:00Z"),
    createMaterial("3", "1", "Unit 6 — Food.docx", 1_153_434, new Date().toISOString()),
    createMaterial("4", "2", "Алгебра, 8 класс.pdf", 12_582_912, "2026-12-05T10:00:00Z"),
    createMaterial("5", "2", "Формулы.md", 18_432, "2026-12-08T10:00:00Z"),
];

function createMaterial(
    id: string,
    subject_id: string,
    file_name: string,
    size_bytes: number,
    created_at: string
): StoredMaterial {
    return { id, subject_id, file_name, size_bytes, status: "ready", created_at };
}

function finishProcessing(material: StoredMaterial) {
    material.status = "ready";
    topics.push(
        ...createTopics(material.subject_id, material.id, "suggested", [
            ["Основные понятия", "Определения из первого раздела", "Страницы: 1, 2"],
            ["Примеры и упражнения", "Как применять правила в задачах", "Страницы: 3"],
        ])
    );
}

async function saveFile(subjectId: string, request: Request) {
    const form = await request.formData();
    const file = form.get("file") as File;
    const now = new Date().toISOString();
    const material = createMaterial(crypto.randomUUID(), subjectId, file.name, file.size, now);
    material.status = "processing";
    await delay(1500);
    materials.unshift(material);
    setTimeout(() => finishProcessing(material), 8000);
    return HttpResponse.json(material, { status: 201 });
}

export const materialHandlers = [
    http.post<{ id: string }>(`${API_URL}/subjects/:id/materials`, ({ params, request }) =>
        saveFile(params.id, request)
    ),

    http.put<{ id: string }>(`${API_URL}/materials/:id`, async ({ params, request }) => {
        const old = materials.find(({ id, status }) => id === params.id && status !== "replaced");
        if (!old) {
            return notFound();
        }
        const response = await saveFile(old.subject_id, request);
        old.status = "replaced";
        return response;
    }),

    http.get<{ id: string }>(`${API_URL}/subjects/:id/materials`, ({ params }) =>
        listOf(materials, params.id)
    ),
];
