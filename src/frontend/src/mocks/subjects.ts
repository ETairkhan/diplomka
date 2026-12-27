import { http, HttpResponse } from "msw";
import { API_URL } from "@/api/client";

const created_at = "2026-12-01T09:00:00Z";

export const subjects = [
    { id: "1", organization_id: "1", name: "Английский язык", created_at },
    { id: "2", organization_id: "1", name: "Математика", created_at },
];

export function notFound() {
    const error = { code: "not_found", message: "", request_id: "mock" };
    return HttpResponse.json({ error }, { status: 404 });
}

export function listOf<T extends { subject_id: string }>(items: T[], subjectId: string) {
    if (!subjects.some((subject) => subject.id === subjectId)) {
        return notFound();
    }
    return HttpResponse.json(items.filter((item) => item.subject_id === subjectId));
}

export const subjectHandlers = [
    http.get(`${API_URL}/subjects`, () =>
        HttpResponse.json([...subjects].sort((a, b) => a.name.localeCompare(b.name)))
    ),

    http.post<never, { name: string }>(`${API_URL}/subjects`, async ({ request }) => {
        const { name } = await request.json();
        if (subjects.some((subject) => subject.name === name)) {
            const error = { code: "subject_already_exists", message: "", request_id: "mock" };
            return HttpResponse.json({ error }, { status: 409 });
        }
        const subject = {
            id: crypto.randomUUID(),
            organization_id: "1",
            name,
            created_at: new Date().toISOString(),
        };
        subjects.push(subject);
        return HttpResponse.json(subject, { status: 201 });
    }),
];
