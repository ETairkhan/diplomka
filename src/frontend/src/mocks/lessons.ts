import { http, HttpResponse } from "msw";
import { API_URL } from "@/api/client";
import type { Lesson } from "@/api/lessons";
import { notFound } from "./subjects";

const stages = [
    "audio_preparation",
    "denoise_vad",
    "transcription",
    "diarization",
    "analysis",
    "report_generation",
] as const;

const lessons: Lesson[] = [
    {
        ...createLesson("1", "1", "1", "2026-12-16", "mixed"),
        status: "processing",
        processing_stage: "analysis",
        processing_state: "processing",
    },
    {
        ...createLesson("2", "2", "1", "2026-12-15", "en"),
        status: "failed",
        processing_stage: "transcription",
        processing_state: "failed",
        error_message: "в записи не найдена речь",
    },
    createLesson("3", "3", "2", "2026-12-15", "ru"),
    createLesson("4", "1", "1", "2026-12-14", "mixed"),
    createLesson("5", "4", "1", "2026-12-12", "en"),
    createLesson("6", "5", "2", "2026-12-12", "ru"),
    createLesson("7", "1", "1", "2026-12-11", "mixed"),
];

function createLesson(
    id: string,
    student_id: string,
    subject_id: string,
    lesson_date: string,
    language: Lesson["language"]
): Lesson {
    return {
        id,
        student_id,
        subject_id,
        lesson_date,
        language,
        status: "completed",
        processing_stage: "report_generation",
        processing_state: "completed",
    };
}

function moveOn(lesson: Lesson) {
    if (lesson.status === "queued") {
        lesson.status = "processing";
        lesson.processing_state = "processing";
        return;
    }
    if (lesson.status !== "processing") {
        return;
    }
    const next = stages[stages.indexOf(lesson.processing_stage!) + 1];
    if (next) {
        lesson.processing_stage = next;
    } else {
        lesson.status = "completed";
        lesson.processing_state = "completed";
    }
}

export const lessonHandlers = [
    // Every request finds the lessons one stage further, so the page can be seen updating.
    http.get(`${API_URL}/lessons`, () => {
        const response = HttpResponse.json(lessons);
        lessons.forEach(moveOn);
        return response;
    }),

    http.post<{ id: string }>(`${API_URL}/lessons/:id/retry`, ({ params }) => {
        const lesson = lessons.find(({ id }) => id === params.id);
        if (!lesson) {
            return notFound();
        }
        if (lesson.status !== "failed") {
            const error = { code: "lesson_not_retryable", message: "", request_id: "mock" };
            return HttpResponse.json({ error }, { status: 409 });
        }
        lesson.status = "queued";
        lesson.processing_stage = "audio_preparation";
        lesson.processing_state = "queued";
        lesson.error_message = null;
        return HttpResponse.json(lesson, { status: 202 });
    }),
];
