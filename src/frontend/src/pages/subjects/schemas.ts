import { z } from "zod";
import { fileType } from "@/lib/files";

const FILE_TYPES = ["PDF", "DOCX", "PPTX", "TXT", "MD"];
const MAX_FILE_SIZE = 20 * 1024 * 1024;

export const newSubjectSchema = z.object({
    name: z.string().trim().min(1, "errors.required").max(100, "errors.tooLong"),
});

export type NewSubject = z.infer<typeof newSubjectSchema>;

export const newMaterialSchema = z.object({
    file: z
        .file()
        .refine((file) => FILE_TYPES.includes(fileType(file.name)), "subjects.wrongType")
        .min(1, "subjects.emptyFile")
        .max(MAX_FILE_SIZE, "subjects.tooBig"),
    teaching_language: z.enum(["en", "ru"]),
});

export type NewMaterial = z.infer<typeof newMaterialSchema>;
