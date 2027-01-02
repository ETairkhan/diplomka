import { z } from "zod";
import { ApiError, request } from "./client";
import upload from "./upload";

const lessonsResponse = z.array(
    z.object({
        id: z.string(),
        enrollment_id: z.string(),
        student_id: z.string(),
        subject_id: z.string(),
        lesson_date: z.string(),
        language: z.enum(["en", "ru", "mixed"]),
        status: z.enum(["uploaded", "queued", "processing", "completed", "failed"]),
        processing_stage: z
            .enum([
                "audio_preparation",
                "denoise_vad",
                "transcription",
                "diarization",
                "analysis",
                "report_generation",
            ])
            .nullish(),
        processing_state: z
            .enum(["queued", "processing", "completed", "failed", "retrying"])
            .nullish(),
        error_message: z.string().nullish(),
        created_at: z.string(),
    })
);

export type Lesson = z.infer<typeof lessonsResponse>[number];

const topicStatus = z.enum(["learned", "partly_learned", "not_learned", "not_assessed"]);

const analysisResponse = z.object({
    summary: z.string(),
    outside_material: z.array(
        z.object({ start_ms: z.number(), title: z.string(), comment: z.string() })
    ),
    recommendations: z.array(z.string()),
    topics: z.array(
        z.object({
            topic_id: z.string(),
            title: z.string(),
            status: topicStatus,
            model_status: topicStatus,
            confirmed_at: z.string().nullable(),
            discussed: z.boolean(),
            reason: z.string(),
            repeated_explanations: z.number(),
            // Empty when the topic was not assessed at the lesson.
            index: z.number().nullable(),
            evidence: z.array(
                z.object({
                    segment: z.number(),
                    start_ms: z.number(),
                    kind: z.enum(["correct", "mistake", "repeat_request", "no_answer"]),
                    quote: z.string(),
                    comment: z.string(),
                    material: z.object({ file: z.string(), place: z.string() }).nullable(),
                })
            ),
        })
    ),
});

export type LessonAnalysis = z.infer<typeof analysisResponse>;
export type AssessedTopic = LessonAnalysis["topics"][number];

// The report for a student or a parent: plain words and no remarks for the teacher.
const reportResponse = z.object({
    title: z.string(),
    summary: z.string(),
    duration_ms: z.number(),
    topics: z.array(
        z.object({
            topic_id: z.string(),
            title: z.string(),
            index: z.number().nullable(),
            advice: z.string().optional(),
        })
    ),
});

export type LessonReport = z.infer<typeof reportResponse>;

const transcriptResponse = z.object({
    duration_ms: z.number(),
    speakers: z.array(
        z.object({ label: z.string(), role: z.enum(["teacher", "student", "unknown"]) })
    ),
    segments: z.array(
        z.object({
            speaker: z.string(),
            start_ms: z.number(),
            text: z.string(),
            words: z.array(z.object({ start_ms: z.number(), end_ms: z.number() })),
        })
    ),
});

export type Transcript = z.infer<typeof transcriptResponse>;

const uploadResponse = z.object({
    lesson: z.object({ id: z.string() }),
    upload_url: z.url({ protocol: /^https?$/ }),
    headers: z.record(z.string(), z.string()),
});

export type UploadTarget = z.infer<typeof uploadResponse>;

export interface NewLessonInput {
    enrollment_id: string;
    lesson_date: string;
    language: Lesson["language"];
    denoise_enabled: boolean;
}

export async function getLessons(): Promise<Lesson[]> {
    return lessonsResponse.parse(await request<unknown>("/lessons"));
}

export async function getLessonAnalysis(id: string): Promise<LessonAnalysis> {
    return analysisResponse.parse(await request<unknown>(`/lessons/${id}/analysis`));
}

export async function getLessonReport(id: string): Promise<LessonReport> {
    try {
        return reportResponse.parse(await request<unknown>(`/lessons/${id}/report`));
    } catch (error) {
        // One lesson without a report must not hide the reports of all the others.
        if (error instanceof ApiError && error.status === 404) {
            return { title: "", summary: "", duration_ms: 0, topics: [] };
        }
        throw error;
    }
}

export async function getTranscript(id: string): Promise<Transcript> {
    return transcriptResponse.parse(await request<unknown>(`/lessons/${id}/transcript`));
}

export async function getRecordingUrl(id: string): Promise<string> {
    const answer = await request<unknown>(`/lessons/${id}/audio`);
    return z.object({ url: z.url() }).parse(answer).url;
}

export async function assessTopic(
    lessonId: string,
    topicId: string,
    status: AssessedTopic["status"]
): Promise<void> {
    await request(`/lessons/${lessonId}/topics/${topicId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
    });
}

export async function retryLesson(id: string): Promise<void> {
    try {
        await request(`/lessons/${id}/retry`, { method: "POST" });
    } catch (error) {
        // 409: the lesson has already been restarted, for example in another tab.
        if (!(error instanceof ApiError && error.status === 409)) {
            throw error;
        }
    }
}

export async function createLesson(
    { enrollment_id, lesson_date, language, denoise_enabled }: NewLessonInput,
    file: File
): Promise<UploadTarget> {
    const lesson = {
        enrollment_id,
        lesson_date,
        language,
        denoise_enabled,
        file_name: file.name,
        file_size: file.size,
    };
    const body = JSON.stringify(lesson);
    return uploadResponse.parse(await request("/lessons", { method: "POST", body }));
}

// The recording goes straight to the file storage, which must not get the access token.
export async function sendRecording(
    { upload_url, headers }: UploadTarget,
    file: File,
    onProgress: (percent: number) => void,
    signal: AbortSignal
): Promise<void> {
    const init = { method: "PUT", headers, body: file, signal };
    const { ok, status } = await upload(upload_url, init, onProgress);
    if (!ok) {
        throw new Error(`The storage answered ${status}`);
    }
}

export async function confirmUpload(id: string): Promise<void> {
    try {
        await request(`/lessons/${id}/upload-complete`, { method: "POST" });
    } catch (error) {
        // The recording has arrived, but its processing did not start. The list offers a restart.
        if (!(error instanceof ApiError && error.code === "upload_unavailable")) {
            throw error;
        }
    }
}
