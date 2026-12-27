import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { deleteTopic } from "@/api/topics";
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
import useTopicMutation from "./useTopicMutation";

type Props = {
    topics: Topic[];
    onClose: () => void;
    children: ReactNode;
};

function DeleteTopics({ topics, onClose, children }: Props) {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const { mutate, reset, isPending, isError } = useTopicMutation(({ id }) => deleteTopic(id));
    const isOne = topics.length === 1;
    const names = topics.map(({ name }) => `«${name}»`).join(", ");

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
            <DialogContent className="sm:max-w-[520px]" onCloseAutoFocus={onClose}>
                <DialogHeader>
                    <DialogTitle>{t(isOne ? "topics.delete" : "topics.deleteMany")}</DialogTitle>
                    <DialogDescription className="wrap-anywhere">
                        {t(isOne ? "topics.deleteText" : "topics.deleteManyText", { names })}{" "}
                        {topics.some(({ status }) => status === "confirmed") &&
                            t("topics.deleteReports")}
                    </DialogDescription>
                </DialogHeader>
                <FormError error={isError ? "errors.server" : ""} />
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
                        className="h-11 bg-destructive px-4 text-[15px] hover:bg-destructive/90"
                        disabled={isPending}
                        onClick={() => mutate(topics, { onSuccess: () => setIsOpen(false) })}
                    >
                        {t("common.delete")}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export default DeleteTopics;
