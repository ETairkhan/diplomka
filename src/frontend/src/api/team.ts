import { z } from "zod";
import { request } from "./client";

const teamResponse = z.array(
    z.object({
        id: z.string(),
        full_name: z.string(),
        email: z.string(),
        role: z.enum(["org_admin", "teacher"]),
        students_count: z.number(),
        is_active: z.boolean(),
    })
);

const invitesResponse = z.array(
    z.object({
        id: z.string(),
        full_name: z.string(),
        email: z.string(),
        role: z.enum(["teacher", "student", "parent"]),
        student_id: z.string().nullable(),
        status: z.enum(["pending", "accepted", "expired"]),
        expires_at: z.string(),
    })
);

export type TeamMember = z.infer<typeof teamResponse>[number];
export type SentInvite = z.infer<typeof invitesResponse>[number];

export async function getTeam(): Promise<TeamMember[]> {
    return teamResponse.parse(await request<unknown>("/team"));
}

export async function getInvites(): Promise<SentInvite[]> {
    return invitesResponse.parse(await request<unknown>("/invites"));
}
