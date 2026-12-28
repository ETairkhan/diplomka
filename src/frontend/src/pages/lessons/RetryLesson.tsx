import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { RefreshCw } from "lucide-react";
import { ApiError } from "@/api/client";
import { retryLesson } from "@/api/lessons";
import { Button } from "@/components/ui/button";

type Props = {
    lessonId: string;
    label: string;
    focusList: () => void;
};

function errorText(error: Error) {
    const status = error instanceof ApiError ? error.status : 0;
    if (status === 403) {
        return "lessons.noConsent";
    }
    return status === 404 ? "lessons.noRecording" : "errors.server";
}

function RetryLesson({ lessonId, label, focusList }: Props) {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const { mutate, isPending, error } = useMutation({
        networkMode: "always",
        mutationFn: () => retryLesson(lessonId),
        // The server can change the lesson even when the restart fails.
        onSettled: () => queryClient.invalidateQueries({ queryKey: ["lessons"] }),
    });

    return (
        <>
            <Button
                variant="outline"
                aria-label={label}
                disabled={isPending}
                onClick={() => {
                    focusList();
                    mutate();
                }}
                className="h-10 gap-2 px-3 text-[13px] @max-2xl:border-transparent @max-2xl:bg-transparent @max-2xl:px-0 @max-2xl:text-primary"
            >
                <RefreshCw className="@max-2xl:hidden" />
                {t("lessons.retry")}
            </Button>
            {error && (
                <p role="alert" className="w-full text-status-red-text">
                    {t(errorText(error))}
                </p>
            )}
        </>
    );
}

export default RetryLesson;
