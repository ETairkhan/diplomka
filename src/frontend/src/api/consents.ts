import { z } from "zod";
import { ApiError, request } from "./client";

const choice = z.object({ label: z.string(), hint: z.string() });

const textResponse = z.object({
    version: z.string(),
    language: z.string(),
    content: z.object({
        screen: z.object({
            title: z.string(),
            subtitle: z.string(),
            points: z.array(z.string()),
            openFullText: z.string(),
            processing: choice,
            training: choice,
            later: z.string(),
            accept: z.string(),
        }),
        fullText: z.object({
            title: z.string(),
            sections: z.array(z.object({ title: z.string(), text: z.array(z.string()) })),
        }),
        withdraw: z.object({
            title: z.string(),
            text: z.string(),
            cancel: z.string(),
            confirm: z.string(),
        }),
    }),
});

const consentsResponse = z.array(
    z.object({
        id: z.string(),
        type: z.enum(["processing", "training"]),
        text_version: z.string(),
        given_at: z.string(),
        revoked_at: z.string().nullish(),
    })
);

export type ConsentText = z.infer<typeof textResponse>;
export type Consent = z.infer<typeof consentsResponse>[number];

// The server accepts a consent only for the current version of the text.
export function isOutdated(error: unknown): boolean {
    return error instanceof ApiError && error.status === 400;
}

export async function getConsentText(role: string): Promise<ConsentText> {
    const query = new URLSearchParams({ language: "ru", role });
    return textResponse.parse(await request<unknown>(`/consents/text?${query}`));
}

export async function getConsents(studentId: string): Promise<Consent[]> {
    return consentsResponse.parse(await request<unknown>(`/students/${studentId}/consents`));
}

export async function giveConsent(
    studentId: string,
    type: Consent["type"],
    text: ConsentText
): Promise<void> {
    await request<unknown>(`/students/${studentId}/consents`, {
        method: "POST",
        body: JSON.stringify({ language: text.language, type, text_version: text.version }),
    });
}

export async function withdrawConsent(studentId: string, type: Consent["type"]): Promise<void> {
    await request<void>(`/students/${studentId}/consents/${type}`, { method: "DELETE" });
}
