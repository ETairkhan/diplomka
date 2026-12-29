import { z } from "zod";

export const grades = ["not_learned", "partly_learned", "learned"] as const;

export const gradeSchema = z.object({ status: z.enum(grades, "report.chooseGrade") });

export type GradeValues = z.infer<typeof gradeSchema>;
