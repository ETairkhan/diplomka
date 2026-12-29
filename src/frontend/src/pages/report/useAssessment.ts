import { useParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/api/client";
import { assessTopic } from "@/api/lessons";
import type { AssessedTopic } from "@/api/lessons";

function useAssessment(topic: AssessedTopic, onSaved: (message: string) => void) {
    const { lessonId = "" } = useParams();
    const queryClient = useQueryClient();
    const { mutate, reset, isPending, error } = useMutation({
        networkMode: "always",
        mutationFn: (status: AssessedTopic["status"]) =>
            assessTopic(lessonId, topic.topic_id, status),
        onSuccess: async (_, status) => {
            // The knowledge map of the student is made from the same results.
            await queryClient.invalidateQueries({ queryKey: ["results"] });
            onSaved(status === topic.status ? "report.savedConfirmed" : "report.savedChanged");
        },
    });
    const isGone = error instanceof ApiError && error.status === 404;

    return {
        assess: mutate,
        reset,
        isPending,
        error: error ? (isGone ? "topics.gone" : "errors.server") : "",
    };
}

export default useAssessment;
