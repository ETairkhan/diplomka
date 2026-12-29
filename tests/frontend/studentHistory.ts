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
                lessons.map(({ date, subject_id = "1", status = "completed" }) => ({
                    id: date,
                    student_id: "1",
                    subject_id,
                    lesson_date: date,
                    language: "mixed",
                    status,
                }))
            )
        ),
        http.get(`${API_URL}/lessons/:id/report`, ({ params }) =>
            HttpResponse.json({
                title: "Путешествия",
                summary: "Говорили о поездках.",
                duration_ms: 3_734_000,
                topics: lessons
                    .find(({ date }) => date === params.id)!
                    .topics!.map(([title, index, advice = ""]) => ({
                        topic_id: title,
                        title,
                        index,
                        advice,
                    })),
            })
        )
    );
}
