import { z } from "zod";
import { today } from "@/lib/dates";
import { fileType } from "@/lib/files";

const VIDEO_TYPES = ["MP4", "MOV", "MKV", "WEBM"];
const AUDIO_TYPES = ["MP3", "WAV", "M4A", "OGG"];
const MAX_FILE_SIZE = 2 * 1024 ** 3;
const MAX_SECONDS = 90 * 60;
const EARLIEST_LESSON = "2000-01-01";

const required = z.string().min(1, "errors.required");

export function isVideo(name: string): boolean {
    return VIDEO_TYPES.includes(fileType(name));
}

export const newLessonSchema = z.object({
    student_id: required,
    enrollment_id: required,
    lesson_date: z
        .string()
        .refine((date) => date >= EARLIEST_LESSON && date <= today(), "upload.wrongDate"),
    language: z.enum(["mixed", "en", "ru"]),
    denoise_enabled: z.boolean(),
    file: z
        .file("upload.noFile")
        .refine(
            ({ name }) => isVideo(name) || AUDIO_TYPES.includes(fileType(name)),
            "upload.wrongType"
        )
        .min(1, "subjects.emptyFile")
        .max(MAX_FILE_SIZE, "upload.tooBig"),
    // The browser cannot read the duration of some formats.
    duration: z.number().max(MAX_SECONDS, "upload.tooLong").optional(),
});

export type NewLesson = z.infer<typeof newLessonSchema>;
