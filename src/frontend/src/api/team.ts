import { z } from "zod";
import { request } from "./client";
import type { InviteLink } from "./client";

const teamResponse = z.array(
    z.object({
        id: z.string(),
        full_name: z.string(),
        email: z.string(),
        role: z.enum(["system_admin", "org_admin", "teacher", "student", "parent"]),
        status: z.enum(["active", "inactive"]),
    })
);

const invitesResponse = z.array(
    z.object({
        id: z.string(),
        full_name: z.string(),
        email: z.string(),
        role: z.enum(["teacher", "student", "parent"]),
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

export async function resendInvite(id: string): Promise<InviteLink> {
    return request<InviteLink>(`/invites/${id}/resend`, { method: "POST" });
}
