import { http, HttpResponse } from "msw";
import { API_URL } from "@/api/client";
import type { Consent } from "@/api/consents";
import { fillNames } from "@/lib/names";
import ru from "../../../../docs/consent/site/ru.json";

const settings = {
    operator: "DATERA EDU",
    operatorId: "000000000000",
    contactEmail: "consent@test.kz",
    version: ru.version,
};

// Student 6 has no consent yet, her parent is only invited.
const consents = new Map(
    ["1", "2", "3", "4", "5"].map((studentId) => [
        studentId,
        [
            createConsent("training", "2026-12-24T09:20:00Z"),
            createConsent("processing", "2026-12-24T09:20:00Z"),
        ],
    ])
);

function createConsent(type: Consent["type"], given_at: string): Consent {
    return { id: crypto.randomUUID(), type, text_version: ru.version, given_at, revoked_at: null };
}

function statusOf(studentId: string, type: Consent["type"]) {
    const last = consents.get(studentId)?.find((c) => c.type === type);
    if (!last) {
        return "missing";
    }
    return last.revoked_at ? "revoked" : "given";
}

export function consentStatus(studentId: string) {
    return {
        processing: statusOf(studentId, "processing"),
        training: statusOf(studentId, "training"),
    };
}

// The file keeps the texts of all roles, the server answers with the requested one.
function textFor(role: string) {
    return JSON.parse(fillNames(JSON.stringify(ru), settings), (_, value) =>
        value?.parent ? value[role] : value
    );
}

function withdraw(studentId: string, type: string) {
    const list = consents.get(studentId) ?? [];
    const revoked_at = new Date().toISOString();
    return list.map((c) => (c.type === type && !c.revoked_at ? { ...c, revoked_at } : c));
}

export const consentHandlers = [
    http.get(`${API_URL}/consents/text`, ({ request }) => {
        const role = new URL(request.url).searchParams.get("role") ?? "";
        const { version, language, ...content } = textFor(role);
        return HttpResponse.json({ version, language, role, content });
    }),

    http.get<{ id: string }>(`${API_URL}/students/:id/consents`, ({ params }) =>
        HttpResponse.json(consents.get(params.id) ?? [])
    ),

    http.post<{ id: string }, { type: Consent["type"] }>(
        `${API_URL}/students/:id/consents`,
        async ({ params, request }) => {
            const { type } = await request.json();
            const consent = createConsent(type, new Date().toISOString());
            consents.set(params.id, [consent, ...withdraw(params.id, type)]);
            return HttpResponse.json(consent, { status: 201 });
        }
    ),

    http.delete<{ id: string; type: string }>(
        `${API_URL}/students/:id/consents/:type`,
        ({ params }) => {
            const active = consents
                .get(params.id)
                ?.some((c) => c.type === params.type && !c.revoked_at);
            if (!active) {
                const error = { code: "consent_not_found", message: "", request_id: "mock" };
                return HttpResponse.json({ error }, { status: 404 });
            }
            consents.set(params.id, withdraw(params.id, params.type));
            return new HttpResponse(null, { status: 204 });
        }
    ),
];
