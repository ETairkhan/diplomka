import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/api/client";
import { confirmUpload, createLesson, sendRecording } from "@/api/lessons";
import type { NewLesson } from "./schemas";

const MINUTE = 60_000;

function useUploadLesson() {
    const queryClient = useQueryClient();
    const controller = useRef<AbortController>(null);
    const [progress, setProgress] = useState({ percent: 0, minutesLeft: 0 });

    const { mutateAsync: confirm } = useMutation({
        mutationFn: confirmUpload,
        // The recording is already in the storage, so a short failure must not cost a new upload.
        retry: (count, error) => count < 3 && !(error instanceof ApiError && error.status < 500),
    });

    const upload = useMutation({
        // By default an upload without a connection waits silently and never fails.
        networkMode: "always",
        mutationFn: async ({ file, ...lesson }: NewLesson) => {
            const { signal } = (controller.current = new AbortController());
            const target = await createLesson(lesson, file);
            signal.throwIfAborted();
            const startedAt = Date.now();
            await sendRecording(
                target,
                file,
                (percent) => {
                    const timeLeft = ((Date.now() - startedAt) * (100 - percent)) / percent;
                    setProgress({ percent, minutesLeft: Math.ceil(timeLeft / MINUTE) });
                },
                signal
            );
            await confirm(target.lesson.id);
        },
        // The upload goes on when the teacher opens another page, so the page cannot guard the tab.
        onMutate: () => {
            setProgress({ percent: 0, minutesLeft: 0 });
            // Two uploads can overlap, so each one has its own guard.
            const guard = new AbortController();
            window.addEventListener("beforeunload", (event) => event.preventDefault(), guard);
            return guard;
        },
        onSettled: (_data, _error, _lesson, guard) => {
            guard?.abort();
            queryClient.invalidateQueries({ queryKey: ["lessons"] });
        },
        onError: () => {
            // The consent or the enrollment may have ended while the page was open.
            queryClient.invalidateQueries({ queryKey: ["students"] });
        },
    });

    function cancel() {
        controller.current?.abort();
        upload.reset();
    }

    return { ...upload, progress, cancel };
}

export default useUploadLesson;
