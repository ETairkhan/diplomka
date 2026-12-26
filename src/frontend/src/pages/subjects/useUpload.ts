import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { replaceMaterial, uploadMaterial } from "@/api/materials";
import type { NewMaterial } from "./schemas";

export type Upload = NewMaterial & { subjectId: string; replacedId?: string };

function useUpload() {
    const queryClient = useQueryClient();
    const [progress, setProgress] = useState<number>();
    const refreshFiles = (subjectId: string) =>
        queryClient.invalidateQueries({ queryKey: ["materials", subjectId] });

    const upload = useMutation({
        // By default an upload without a connection waits silently and never fails.
        networkMode: "always",
        mutationFn: ({ subjectId, replacedId, file, teaching_language }: Upload) =>
            replacedId
                ? replaceMaterial(replacedId, file, teaching_language, setProgress)
                : uploadMaterial(subjectId, file, teaching_language, setProgress),
        onMutate: () => setProgress(undefined),
        onSuccess: (_data, { subjectId }) => refreshFiles(subjectId),
        onError: (_error, { subjectId }) => {
            // The server can keep a file even when it answers with an error.
            refreshFiles(subjectId);
        },
    });

    return { ...upload, progress };
}

export default useUpload;
