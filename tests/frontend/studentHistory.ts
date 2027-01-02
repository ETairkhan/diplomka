import { http, HttpResponse } from "msw";
import { API_URL } from "@/api/client";
import { server } from "./helpers";

export const english = {
    id: "1",
    enrollment_id: "1-1",
    name: "Английский язык",
    teaching_language: "en",
    teacher_name: "Алия Нурланова",
};
export const math = { id: "2", enrollment_id: "1-2", name: "Математика", teaching_language: "ru" };

export type History = {
    date: string;
    subject_id?: string;
    status?: string;
    stage?: string;
    state?: string;
    created_at?: string;
    topics?: [title: string, index: number | null, advice?: string][];
}[];

export function setSubjects(...subjects: object[]) {
    const student = {
        id: "1",
        full_name: "Айгерим Садыкова",
        birth_date: "2012-05-14",
        subjects,
        consent_status: { processing: "given", training: "given" },
    };
    server.use(http.get(`${API_URL}/students`, () => HttpResponse.json([student])));
}

export function setLessons(lessons: History) {
    server.use(
        http.get(`${API_URL}/lessons`, () =>
            HttpResponse.json(
                lessons.map((lesson) => ({
                    id: lesson.date,
                    enrollment_id: "1-" + (lesson.subject_id ?? "1"),
                    student_id: "1",
                    subject_id: lesson.subject_id ?? "1",
                    lesson_date: lesson.date,
                    language: "mixed",
                    status: lesson.status ?? "completed",
                    processing_stage: lesson.stage,
                    processing_state: lesson.state,
                    created_at: lesson.created_at ?? new Date().toISOString(),
                }))
            )
        ),
        http.get(`${API_URL}/lessons/:id/report`, ({ params }) => {
            const { stage, state, topics } = lessons.find(({ date }) => date === params.id)!;
            // The server writes the report only after the analysis.
            if (stage === "analysis" || (stage && state !== "completed")) {
                return new HttpResponse(null, { status: 404 });
            }
            return HttpResponse.json({
                title: "Путешествия",
                summary: "Говорили о поездках.",
                duration_ms: 3_734_000,
                topics: topics!.map(([title, index, advice = ""]) => ({
                    topic_id: title,
                    title,
                    index,
                    advice,
                })),
            });
        })
    );
}
