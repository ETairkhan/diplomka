import { useTranslation } from "react-i18next";
import type { Lesson } from "@/api/lessons";
import Badge from "@/components/Badge";
import { stepOf } from "./steps";

const colors = { completed: "green", failed: "red" } as const;

type Props = {
    lesson: Lesson;
};

function LessonBadge({ lesson }: Props) {
    const { t } = useTranslation();
    const { status } = lesson;

    if (status === "completed" || status === "failed") {
        return <Badge color={colors[status]}>{t("lessons.tab_" + status)}</Badge>;
    }

    return (
        <Badge color="blue">
            {t("lessons.step_" + (status === "uploaded" ? "waiting" : stepOf(lesson)))}
        </Badge>
    );
}

export default LessonBadge;
