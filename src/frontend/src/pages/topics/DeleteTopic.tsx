import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Trash2 } from "lucide-react";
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
    topic: Topic;
    onClose: () => void;
};

function DeleteTopic({ topic, onClose }: Props) {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const { mutate, reset, isPending, isError } = useTopicMutation(deleteTopic);
    const { id, name, status } = topic;

    function changeOpen(value: boolean) {
        setIsOpen(value);
        reset();
    }

    return (
        <Dialog open={isOpen} onOpenChange={changeOpen}>
            <DialogTrigger asChild>
                <Button
                    variant="ghost"
                    aria-label={t("topics.deleteNamed", { name })}
                    className="size-10 text-slate-600"
                >
                    <Trash2 />
                </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[520px]" onCloseAutoFocus={onClose}>
                <DialogHeader>
                    <DialogTitle>{t("topics.delete")}</DialogTitle>
                    <DialogDescription className="wrap-anywhere">
                        {t(status === "confirmed" ? "topics.deleteConfirmed" : "topics.deleteNew", {
                            name,
                        })}
                    </DialogDescription>
                </DialogHeader>
                <FormError error={isError ? "errors.server" : ""} />
                <DialogFooter>
                    <DialogClose asChild>
                        <Button variant="outline" className="h-11 px-4 text-[15px]">
                            {t("common.cancel")}
                        </Button>
                    </DialogClose>
                    <Button
                        className="h-11 bg-destructive px-4 text-[15px] hover:bg-destructive/90"
                        disabled={isPending}
                        onClick={() => mutate(id, { onSuccess: () => setIsOpen(false) })}
                    >
                        {t("common.delete")}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export default DeleteTopic;
