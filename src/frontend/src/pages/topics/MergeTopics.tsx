import { useState } from "react";
import { useTranslation } from "react-i18next";
import { GitMerge } from "lucide-react";
import { ApiError } from "@/api/client";
import { mergeTopic } from "@/api/topics";
import type { Topic } from "@/api/topics";
import FormError from "@/components/FormError";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import TopicStatus from "./TopicStatus";
import useTopicMutation from "./useTopicMutation";

type Props = {
    topics: Topic[];
    onMerged: () => void;
    onClose: () => void;
};

function MergeTopics({ topics, onMerged, onClose }: Props) {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const [chosenId, setChosenId] = useState("");
    // A new topic is not used in the analysis, so a confirmed one is a better choice to stay.
    const target =
        topics.find(({ id }) => id === chosenId) ??
        topics.find(({ status }) => status === "confirmed") ??
        topics[0];
    const { mutate, reset, isPending, error } = useTopicMutation(({ id }) =>
        mergeTopic(id, target.id)
    );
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
            <DialogTrigger asChild>
                <Button className="h-10 gap-2 bg-transparent px-3" disabled={topics.length < 2}>
                    <GitMerge />
                    {t("topics.merge")}
                </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[520px]" onCloseAutoFocus={onClose}>
                <DialogHeader>
                    <DialogTitle>{t("topics.mergeTitle")}</DialogTitle>
                    <DialogDescription>{t("topics.mergeText")}</DialogDescription>
                </DialogHeader>
                <fieldset disabled={isPending} className="flex flex-col gap-2">
                    <legend className="mb-2 text-[13px] font-medium">{t("topics.stays")}</legend>
                    {topics.map((topic) => (
                        <label
                            key={topic.id}
                            className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 has-checked:border-primary has-checked:bg-accent"
                        >
                            <input
                                type="radio"
                                name="target"
                                className="size-4.5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-ring"
                                autoFocus={topic === target}
                                checked={topic === target}
                                onChange={() => setChosenId(topic.id)}
                            />
                            <span className="min-w-0 flex-1 wrap-anywhere">
                                {topic.name}
                                {topic.description && (
                                    <span className="mt-0.5 block text-xs text-slate-600">
                                        {topic.description}
                                    </span>
                                )}
                            </span>
                            <TopicStatus status={topic.status} />
                        </label>
                    ))}
                </fieldset>
                <FormError error={error ? (isGone ? "topics.mergeGone" : "errors.server") : ""} />
                <DialogFooter>
                    <DialogClose asChild>
                        <Button
                            variant="outline"
                            className="h-11 px-4 text-[15px]"
                            disabled={isPending}
                        >
                            {t("common.cancel")}
                        </Button>
                    </DialogClose>
                    <Button
                        className="h-11 px-4 text-[15px]"
                        disabled={isPending || topics.length < 2}
                        onClick={() =>
                            mutate(
                                topics.filter((topic) => topic !== target),
                                { onSuccess: onMerged }
                            )
                        }
                    >
                        {t("topics.merge")}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export default MergeTopics;
