import { useState } from "react";
import type { ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api/client";
import type { Topic } from "@/api/topics";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import type { TopicValues } from "./schemas";
import TopicForm from "./TopicForm";

type Props = {
    topic?: Topic;
    defaultName?: string;
    onSave: (values: TopicValues) => Promise<void>;
    children: ReactNode;
};

function TopicDialog({ topic, defaultName, onSave, children }: Props) {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const queryClient = useQueryClient();
    const { mutate, reset, isPending, error } = useMutation({
        // By default a request made offline waits silently and is sent later, even from a closed window.
        networkMode: "always",
        mutationFn: onSave,
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ["materials"] }),
    });
    const isGone = error instanceof ApiError && error.status === 404;

    function changeOpen(value: boolean) {
        // Closing would look like a cancellation, but the server is already working.
        if (isPending) {
            return;
        }
        setIsOpen(value);
        reset();
    }

    return (
        <Dialog open={isOpen} onOpenChange={changeOpen}>
            <DialogTrigger asChild>{children}</DialogTrigger>
            <DialogContent className="sm:max-w-[520px]">
                <DialogHeader>
                    <DialogTitle>{t(topic ? "topics.edit" : "topics.add")}</DialogTitle>
                    <DialogDescription>
                        {t(topic ? "topics.editText" : "topics.addText")}
                    </DialogDescription>
                </DialogHeader>
                <TopicForm
                    topic={topic}
                    defaultName={defaultName}
                    saving={isPending}
                    error={error ? (isGone ? "topics.gone" : "errors.server") : ""}
                    onSave={(values) => mutate(values, { onSuccess: () => setIsOpen(false) })}
                />
            </DialogContent>
        </Dialog>
    );
}

export default TopicDialog;
