import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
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
    onSave: (values: TopicValues) => Promise<void>;
    children: ReactNode;
};

function TopicDialog({ topic, onSave, children }: Props) {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>{children}</DialogTrigger>
            <DialogContent className="sm:max-w-[520px]">
                <DialogHeader>
                    <DialogTitle>{t(topic ? "topics.edit" : "topics.add")}</DialogTitle>
                    <DialogDescription>
                        {t(topic ? "topics.editText" : "topics.addText")}
                    </DialogDescription>
                </DialogHeader>
                <TopicForm topic={topic} onSave={onSave} onSaved={() => setIsOpen(false)} />
            </DialogContent>
        </Dialog>
    );
}

export default TopicDialog;
