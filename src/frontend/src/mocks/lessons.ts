import { delay, http, HttpResponse } from "msw";
import { API_URL } from "@/api/client";
import type { AssessedTopic, Lesson, NewLessonInput } from "@/api/lessons";
import { analysisOf, assessTopic } from "./analyses";
import { consentStatus } from "./consents";
import { createRecording, transcriptOf } from "./recordings";
import { parentReportOf } from "./parentReports";
import { reportOf } from "./reports";
import { isParent, ownStudentsOf } from "./students";
import { notFound } from "./subjects";

const STORAGE_URL = "http://localhost:9000/recordings";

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
    createLesson("8", "2", "1", "2026-12-08", "en"),
    createLesson("9", "1", "1", "2026-12-07", "en"),
    createLesson("10", "1", "1", "2026-11-25", "mixed"),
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
        enrollment_id: student_id + "-" + subject_id,
        student_id,
        subject_id,
        lesson_date,
        language,
        status: "completed",
        processing_stage: "report_generation",
        processing_state: "completed",
        created_at: lesson_date + "T12:00:00Z",
    };
}

function consentRequired() {
    const error = { code: "consent_required", message: "", request_id: "mock" };
    return HttpResponse.json({ error }, { status: 403 });
}

function moveOn(lesson: Lesson) {
    if (lesson.status === "queued") {
        lesson.status = "processing";
        lesson.processing_state = "processing";
        return;
    }
    if (lesson.status === "completed") {
        lesson.processing_state = "completed";
        return;
    }
    if (lesson.status !== "processing") {
        return;
    }
    lesson.processing_stage = stages[stages.indexOf(lesson.processing_stage!) + 1];
    // The server does not wait for the reports to call a lesson completed.
    if (lesson.processing_stage === "report_generation") {
        lesson.status = "completed";
    }
}

export const lessonHandlers = [
    // Every request finds the lessons one stage further, so the page can be seen updating.
    http.get(`${API_URL}/lessons`, ({ request }) => {
        const own = ownStudentsOf(request);
        const response = HttpResponse.json(
            lessons.filter(({ student_id }) => !own || own.includes(student_id))
        );
        lessons.forEach(moveOn);
        return response;
    }),

    http.get<{ id: string }>(`${API_URL}/lessons/:id/analysis`, ({ params }) =>
        lessons.some(({ id, status }) => id === params.id && status === "completed")
            ? HttpResponse.json(analysisOf(params.id))
            : notFound()
    ),

    http.get<{ id: string }>(`${API_URL}/lessons/:id/report`, ({ params, request }) =>
        lessons.some(
            ({ id, processing_stage, processing_state, student_id }) =>
                id === params.id &&
                processing_stage === "report_generation" &&
                processing_state === "completed" &&
                ownStudentsOf(request)?.includes(student_id)
        )
            ? HttpResponse.json(isParent(request) ? parentReportOf(params.id) : reportOf(params.id))
            : notFound()
    ),

    http.get<{ id: string }>(`${API_URL}/lessons/:id/transcript`, ({ params }) =>
        HttpResponse.json(transcriptOf(params.id))
    ),

    http.get<{ id: string }>(`${API_URL}/lessons/:id/audio`, ({ params }) => {
        const lesson = lessons.find(({ id }) => id === params.id);
        // The oldest recording has already been deleted.
        if (!lesson || lesson.id === "10") {
            return notFound();
        }
        if (consentStatus(lesson.student_id).processing !== "given") {
            return consentRequired();
        }
        // The player asks for parts of a file, and a mocked storage cannot see which part it needs.
        return HttpResponse.json({ url: URL.createObjectURL(createRecording()) });
    }),

    http.patch<{ id: string; topicId: string }, Pick<AssessedTopic, "status">>(
        `${API_URL}/lessons/:id/topics/:topicId`,
        async ({ params, request }) => {
            const { status } = await request.json();
            return assessTopic(params.id, params.topicId, status)
                ? HttpResponse.json(analysisOf(params.id))
                : notFound();
        }
    ),

    http.post<never, NewLessonInput>(`${API_URL}/lessons`, async ({ request }) => {
        const { enrollment_id, lesson_date, language } = await request.json();
        const [studentId, subjectId] = enrollment_id.split("-");
        if (consentStatus(studentId).processing !== "given") {
            return consentRequired();
        }
        const id = crypto.randomUUID();
        const lesson: Lesson = {
            ...createLesson(id, studentId, subjectId, lesson_date, language),
            status: "uploaded",
            processing_stage: null,
            processing_state: null,
        };
        lessons.unshift(lesson);
        const upload = {
            upload_url: `${STORAGE_URL}/${id}`,
            headers: { "Content-Type": "video/mp4" },
        };
        return HttpResponse.json({ lesson, ...upload }, { status: 201 });
    }),

    http.put(`${STORAGE_URL}/:id`, async () => {
        await delay(1500);
        return new HttpResponse(null);
    }),

    http.post<{ id: string }>(`${API_URL}/lessons/:id/upload-complete`, ({ params }) => {
        const lesson = lessons.find(({ id }) => id === params.id);
        if (!lesson) {
            return notFound();
        }
        lesson.status = "queued";
        lesson.processing_stage = "audio_preparation";
        lesson.processing_state = "queued";
        return HttpResponse.json(lesson);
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
