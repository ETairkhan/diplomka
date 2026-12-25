import { z } from "zod";

export const newInviteSchema = z
    .object({
        role: z.enum(["teacher", "student", "parent"]),
        email: z.email("errors.email").max(254, "errors.tooLong"),
        full_name: z.string().trim().max(200, "errors.tooLong"),
        student_id: z.string(),
    })
    .refine((invite) => invite.role === "student" || invite.full_name, {
        path: ["full_name"],
        error: "errors.required",
    })
    .refine((invite) => invite.role === "teacher" || invite.student_id, {
        path: ["student_id"],
        error: "team.chooseStudent",
    });

export type NewInvite = z.infer<typeof newInviteSchema>;
