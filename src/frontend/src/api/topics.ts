import { z } from "zod";
import { request } from "./client";

const topicsResponse = z.array(
    z.object({
        id: z.string(),
        name: z.string(),
        description: z.string().nullish(),
        location: z.string().nullish(),
        status: z.enum(["suggested", "confirmed", "rejected", "merged"]),
        source_material_id: z.string().nullish(),
    })
);

export type Topic = z.infer<typeof topicsResponse>[number];

export async function getTopics(subjectId: string): Promise<Topic[]> {
    return topicsResponse.parse(await request<unknown>(`/subjects/${subjectId}/topics`));
}

export async function confirmTopic(id: string): Promise<void> {
    await request(`/topics/${id}/confirm`, { method: "POST" });
}
