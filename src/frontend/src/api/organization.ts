import { z } from "zod";
import { request } from "./client";

const organizationResponse = z.object({
    name: z.string(),
    type: z.enum(["tutoring_center", "language_school", "online_school", "other"]),
    student_pause_seconds: z.number(),
});

export type Organization = z.infer<typeof organizationResponse>;

export async function getOrganization(): Promise<Organization> {
    return organizationResponse.parse(await request<unknown>("/organization/settings"));
}

export async function updateOrganization(input: Organization): Promise<void> {
    await request<unknown>("/organization/settings", {
        method: "PATCH",
        body: JSON.stringify(input),
    });
}
