import { delay, http, HttpResponse } from "msw";
import { API_URL } from "@/api/client";
import type { Material } from "@/api/materials";
import type { Topic } from "@/api/topics";
import { subjects } from "./subjects";

type StoredMaterial = Material & { subject_id: string };
type StoredTopic = Topic & { subject_id: string; source: "custom" | "material" };

const materials: StoredMaterial[] = [
    createMaterial("1", "1", "Unit 5 — Travel.pdf", 4_404_019, "2026-12-02T09:00:00Z"),
    createMaterial("2", "1", "Grammar — Past tenses.pptx", 9_332_326, "2026-12-02T09:10:00Z"),
    createMaterial("3", "1", "Unit 6 — Food.docx", 1_153_434, new Date().toISOString()),
    createMaterial("4", "2", "Алгебра, 8 класс.pdf", 12_582_912, "2026-12-05T10:00:00Z"),
    createMaterial("5", "2", "Формулы.md", 18_432, "2026-12-08T10:00:00Z"),
];

const topics: StoredTopic[] = [
    ...createTopics("1", "1", "confirmed", [
        "Vocabulary: Travel",
        "Irregular verbs",
        "Booking a hotel",
        "At the airport",
        "Asking for directions",
        "Prepositions of place",
        "Comparatives",
        "Superlatives",
    ]),
    ...createTopics("1", "2", "confirmed", [
        "Present Perfect vs Past Simple",
        "Questions «Have you ever…?»",
        "Past Simple",
        "Past Continuous",
        "Used to",
        "Time expressions",
    ]),
    ...createTopics("1", "3", "suggested", [
        "Countable and uncountable nouns",
        "Some / any",
        "Food vocabulary",
    ]),
    ...createTopics("2", "4", "confirmed", [
        "Квадратные уравнения",
        "Теорема Виета",
        "Квадратный корень",
        "Линейная функция",
        "Системы уравнений",
        "Неравенства",
    ]),
    ...createTopics("2", "5", "confirmed", [
        "Формулы сокращённого умножения",
        "Свойства степеней",
        "Разложение на множители",
    ]),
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

function createTopics(
    subject_id: string,
    source_material_id: string,
    status: Topic["status"],
    names: string[]
): StoredTopic[] {
    return names.map((name, i) => ({
        id: `${source_material_id}-${i + 1}`,
        subject_id,
        name,
        status,
        source: "material",
        source_material_id,
    }));
}

function notFound() {
    const error = { code: "not_found", message: "", request_id: "mock" };
    return HttpResponse.json({ error }, { status: 404 });
}

function listOf<T extends { subject_id: string }>(items: T[], subjectId: string) {
    if (!subjects.some((subject) => subject.id === subjectId)) {
        return notFound();
    }
    return HttpResponse.json(items.filter((item) => item.subject_id === subjectId));
}

function finishProcessing(material: StoredMaterial) {
    material.status = "ready";
    topics.push(
        ...createTopics(material.subject_id, material.id, "suggested", [
            "Основные понятия",
            "Примеры и упражнения",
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

    http.get<{ id: string }>(`${API_URL}/subjects/:id/topics`, ({ params }) =>
        listOf(topics, params.id)
    ),
];
