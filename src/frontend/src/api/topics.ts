import { z } from "zod";
import { ApiError, request } from "./client";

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

type TopicInput = {
    name: string;
    description: string;
};

export async function getTopics(subjectId: string): Promise<Topic[]> {
    return topicsResponse.parse(await request<unknown>(`/subjects/${subjectId}/topics`));
}

export async function confirmTopic(id: string): Promise<void> {
    try {
        await request(`/topics/${id}/confirm`, { method: "POST" });
    } catch (error) {
        // 409: a colleague has already confirmed this topic.
        if (!(error instanceof ApiError && error.status === 409)) {
            throw error;
        }
    }
}

export async function mergeTopic(id: string, target_topic_id: string): Promise<void> {
    await request(`/topics/${id}/merge`, {
        method: "POST",
        body: JSON.stringify({ target_topic_id }),
    });
}

export async function createTopic(subjectId: string, input: TopicInput): Promise<void> {
    await request(`/subjects/${subjectId}/topics`, {
        method: "POST",
        body: JSON.stringify(input),
    });
}

export async function updateTopic(id: string, input: TopicInput): Promise<void> {
    await request(`/topics/${id}`, { method: "PATCH", body: JSON.stringify(input) });
}

export async function deleteTopic(id: string): Promise<void> {
    try {
        await request(`/topics/${id}`, { method: "DELETE" });
    } catch (error) {
        // 404: a colleague has already deleted this topic.
        if (!(error instanceof ApiError && error.status === 404)) {
            throw error;
        }
    }
}
