import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { uploadMaterial } from "@/api/materials";
import type { NewMaterial } from "./schemas";

type Upload = NewMaterial & { subjectId: string };

function useUpload() {
    const queryClient = useQueryClient();
    const [progress, setProgress] = useState<number>();
    const refreshFiles = (subjectId: string) =>
        queryClient.invalidateQueries({ queryKey: ["materials", subjectId] });

    const upload = useMutation({
        // By default an upload without a connection waits silently and never fails.
        networkMode: "always",
        mutationFn: ({ subjectId, file, teaching_language }: Upload) =>
            uploadMaterial(subjectId, file, teaching_language, setProgress),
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
