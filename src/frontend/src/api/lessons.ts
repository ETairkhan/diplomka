import { z } from "zod";
import { ApiError, request } from "./client";

const lessonsResponse = z.array(
    z.object({
        id: z.string(),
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
    })
);

export type Lesson = z.infer<typeof lessonsResponse>[number];

export async function getLessons(): Promise<Lesson[]> {
    return lessonsResponse.parse(await request<unknown>("/lessons"));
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
