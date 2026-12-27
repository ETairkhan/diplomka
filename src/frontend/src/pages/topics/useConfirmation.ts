import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/api/client";
import { confirmTopic } from "@/api/topics";
import type { Topic } from "@/api/topics";

function useConfirmation(subjectId: string) {
    const queryClient = useQueryClient();
    const refreshTopics = () =>
        queryClient.invalidateQueries({ queryKey: ["materials", subjectId] });

    return useMutation({
        networkMode: "always",
        mutationFn: async (topics: Topic[]) => {
            // One by one, so after an error the list shows exactly what is left to confirm.
            for (const topic of topics) {
                try {
                    await confirmTopic(topic.id);
                } catch (error) {
                    // 409: a colleague has already confirmed this topic.
                    if (!(error instanceof ApiError && error.status === 409)) {
                        throw error;
                    }
                }
            }
        },
        onSuccess: refreshTopics,
        onError: () => {
            refreshTopics();
        },
    });
}

export default useConfirmation;
