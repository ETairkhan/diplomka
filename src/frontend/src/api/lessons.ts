import { z } from "zod";
import { request } from "./client";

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
