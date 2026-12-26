import { useQuery } from "@tanstack/react-query";
import { getMaterials } from "@/api/materials";
import type { Material } from "@/api/materials";
import { getTopics } from "@/api/topics";

function isInProgress({ status }: Material) {
    return status === "uploaded" || status === "processing";
}

function useMaterials(subjectId: string) {
    return useQuery({
        queryKey: ["materials", subjectId],
        queryFn: async () => {
            // Topics go second, so a file that is already processed never comes without them.
            const files = await getMaterials(subjectId);
            const topics = await getTopics(subjectId);
            return { files: files.filter((file) => file.status !== "replaced"), topics };
        },
        refetchInterval: ({ state }) => state.data?.files.some(isInProgress) && 5000,
    });
}

export default useMaterials;
