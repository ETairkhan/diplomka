import { http, HttpResponse } from "msw";
import { API_URL } from "@/api/client";
import type { Topic } from "@/api/topics";
import { listOf, notFound } from "./subjects";

type StoredTopic = Topic & { subject_id: string; source: "custom" | "material" };
type TopicInput = { name: string; description?: string };
type TopicText = [name: string, description?: string, location?: string];

export const topics: StoredTopic[] = [
    ...createTopics("1", "1", "confirmed", [
        ["Vocabulary: Travel", "Слова по теме «Путешествия»", "Страницы: 10, 11"],
        ["Irregular verbs", "Три формы неправильных глаголов", "Страницы: 14"],
        ["Booking a hotel"],
        ["At the airport"],
        ["Asking for directions"],
        ["Prepositions of place"],
        ["Comparatives"],
        ["Superlatives"],
    ]),
    ...createTopics("1", "2", "confirmed", [
        [
            "Present Perfect vs Past Simple",
            "Когда событие в прошлом связано со временем, а когда с опытом",
            "Слайды: 4, 5, 6, 7, 8",
        ],
        ["Questions «Have you ever…?»", "Вопросы об опыте и короткие ответы", "Слайды: 9"],
        ["Past Simple"],
        ["Past Continuous"],
        ["Used to"],
        ["Time expressions"],
    ]),
    ...createTopics("1", "3", "suggested", [
        [
            "Countable and uncountable nouns",
            "Исчисляемые и неисчисляемые существительные",
            "Разделы: 3",
        ],
        ["Some / any", "Some и any в утверждениях и вопросах", "Разделы: 4"],
        ["Food vocabulary", "Слова по теме «Еда и напитки»", "Разделы: 1, 2"],
    ]),
    ...createTopics("2", "4", "confirmed", [
        ["Квадратные уравнения"],
        ["Теорема Виета"],
        ["Квадратный корень"],
        ["Линейная функция"],
        ["Системы уравнений"],
        ["Неравенства"],
    ]),
    ...createTopics("2", "5", "confirmed", [
        ["Формулы сокращённого умножения"],
        ["Свойства степеней"],
        ["Разложение на множители"],
    ]),
];

export function createTopics(
    subject_id: string,
    source_material_id: string,
    status: Topic["status"],
    texts: TopicText[]
): StoredTopic[] {
    return texts.map(([name, description, location], i) => ({
        id: `${source_material_id}-${i + 1}`,
        subject_id,
        name,
        description,
        location,
        status,
        source: "material",
        source_material_id,
    }));
}

export const topicHandlers = [
    http.get<{ id: string }>(`${API_URL}/subjects/:id/topics`, ({ params }) =>
        listOf(topics, params.id)
    ),

    http.post<{ id: string }, TopicInput>(
        `${API_URL}/subjects/:id/topics`,
        async ({ params, request }) => {
            const { name, description } = await request.json();
            const topic: StoredTopic = {
                id: crypto.randomUUID(),
                subject_id: params.id,
                name,
                description: description || null,
                status: "confirmed",
                source: "custom",
            };
            topics.push(topic);
            return HttpResponse.json(topic, { status: 201 });
        }
    ),

    http.patch<{ id: string }, TopicInput>(`${API_URL}/topics/:id`, async ({ params, request }) => {
        const { name, description } = await request.json();
        const topic = topics.find(({ id }) => id === params.id);
        if (!topic) {
            return notFound();
        }
        Object.assign(topic, { name, description: description || null });
        return HttpResponse.json(topic);
    }),

    http.post<{ id: string }, { target_topic_id: string }>(
        `${API_URL}/topics/:id/merge`,
        async ({ params, request }) => {
            const { target_topic_id } = await request.json();
            const source = topics.find(({ id }) => id === params.id);
            const target = topics.find(({ id }) => id === target_topic_id);
            if (!source || !target || source.status === "merged" || target.status === "merged") {
                return notFound();
            }
            source.status = "merged";
            return new HttpResponse(null, { status: 204 });
        }
    ),

    http.delete<{ id: string }>(`${API_URL}/topics/:id`, ({ params }) => {
        const index = topics.findIndex(({ id }) => id === params.id);
        if (index < 0) {
            return notFound();
        }
        topics.splice(index, 1);
        return new HttpResponse(null, { status: 204 });
    }),

    http.post<{ id: string }>(`${API_URL}/topics/:id/confirm`, ({ params }) => {
        const topic = topics.find(({ id }) => id === params.id);
        if (!topic) {
            return notFound();
        }
        if (topic.status !== "suggested") {
            const error = { code: "topic_not_confirmable", message: "", request_id: "mock" };
            return HttpResponse.json({ error }, { status: 409 });
        }
        topic.status = "confirmed";
        return HttpResponse.json(topic);
    }),
];
