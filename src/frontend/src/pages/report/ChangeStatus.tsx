import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pencil } from "lucide-react";
import type { AssessedTopic } from "@/api/lessons";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import GradeForm from "./GradeForm";
import useAssessment from "./useAssessment";

type Props = {
    topic: AssessedTopic;
    disabled: boolean;
    onSaved: (message: string) => void;
};

function ChangeStatus({ topic, disabled, onSaved }: Props) {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const { assess, reset, isPending, error } = useAssessment(topic, onSaved);
    const { title } = topic;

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
                <Button
                    variant="outline"
                    aria-label={t("topics.editNamed", { name: title })}
                    disabled={disabled}
                    className="h-10 gap-2 px-3 text-[13px]"
                >
                    <Pencil className="size-3.5" />
                    {t("report.change")}
                </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[520px]">
                <DialogHeader>
                    <DialogTitle>{t("report.changeTitle")}</DialogTitle>
                    <DialogDescription className="wrap-anywhere">
                        {t("report.changeText", { title })}
                    </DialogDescription>
                </DialogHeader>
                <GradeForm
                    topic={topic}
                    saving={isPending}
                    error={error}
                    onSave={({ status }) => assess(status, { onSuccess: () => setIsOpen(false) })}
                />
            </DialogContent>
        </Dialog>
    );
}

export default ChangeStatus;
