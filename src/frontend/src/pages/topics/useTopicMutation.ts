import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Topic } from "@/api/topics";

function useTopicMutation(change: (topic: Topic) => Promise<void>) {
    const queryClient = useQueryClient();
    const refreshTopics = () => queryClient.invalidateQueries({ queryKey: ["materials"] });

    return useMutation({
        networkMode: "always",
        mutationFn: async (topics: Topic[]) => {
            // One by one, so after an error the list shows exactly what is left.
            for (const topic of topics) {
                await change(topic);
            }
        },
        onSuccess: refreshTopics,
        onError: () => {
            refreshTopics();
        },
    });
}

export default useTopicMutation;
