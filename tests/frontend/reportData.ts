export const lesson = {
    id: "4",
    enrollment_id: "1-1",
    created_at: "2026-12-16T10:00:00Z",
    student_id: "1",
    subject_id: "1",
    lesson_date: "2026-12-14",
    language: "mixed",
    status: "completed",
};

export const mistake = {
    segment: 12,
    start_ms: 760_000,
    kind: "mistake",
    quote: "I have been to Almaty last summer",
    comment: "Здесь нужно Past Simple",
    material: { file: "Grammar.pptx", place: "slide 6" },
};

export function createTopic(title: string, status: string, fields = {}) {
    return {
        topic_id: title,
        title,
        status,
        model_status: status,
        confirmed_at: null as string | null,
        discussed: true,
        reason: "",
        repeated_explanations: 0,
        evidence: [],
        index: { learned: 100, partly_learned: 50, not_learned: 0 }[status] ?? null,
        ...fields,
    };
}

export const analysis = {
    summary: "Говорили о путешествиях.",
    outside_material: [
        { start_ms: 3_150_000, title: "Articles a / an / the", comment: "Разобрали два примера" },
    ],
    recommendations: ["Разобрать примеры с last summer", "Повторить неправильные глаголы"],
    topics: [
        createTopic("Irregular verbs", "partly_learned", { repeated_explanations: 3 }),
        createTopic("Present Perfect", "not_learned", {
            reason: "Ученик путает времена.",
            evidence: [mistake],
        }),
        createTopic("Questions", "learned", { confirmed_at: "2026-12-15T10:00:00Z" }),
        createTopic("Used to", "not_assessed", { discussed: false }),
    ],
};
