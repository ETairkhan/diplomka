import { useMutation, useQueryClient } from "@tanstack/react-query";

function useTopicMutation<T>(mutationFn: (input: T) => Promise<void>) {
    const queryClient = useQueryClient();

    return useMutation({
        // By default a request made offline waits silently and is sent later, even from a closed window.
        networkMode: "always",
        mutationFn,
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ["materials"] }),
    });
}

export default useTopicMutation;
