import { useTranslation } from "react-i18next";
import { RefreshCw } from "lucide-react";
import type { Lesson } from "@/api/lessons";
import { isInProgress } from "@/pages/lessons/steps";

type Props = {
    lesson: Lesson;
    about: string[];
};

function PendingCard({ lesson, about }: Props) {
    const { t } = useTranslation();
    const state = isInProgress(lesson) ? "processing" : lesson.status;

    return (
        <li className="flex flex-col rounded-xl border p-6 text-sm text-slate-600">
            <p className="text-xs text-muted-foreground">{about.join(" · ")}</p>
            <h3 className="mt-1 text-base font-semibold">{t("myLessons.title_" + state)}</h3>
            <p className="mt-2">{t("myLessons.text_" + state)}</p>
            {state === "processing" && (
                <p className="mt-auto flex items-center gap-2 pt-4 text-[13px]">
                    <RefreshCw aria-hidden className="size-4 shrink-0" />
                    {t("myLessons.howLong")}
                </p>
            )}
        </li>
    );
}

export default PendingCard;
