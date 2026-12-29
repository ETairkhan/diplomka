import { useTranslation } from "react-i18next";
import type { Lesson } from "@/api/lessons";
import type { Student } from "@/api/students";
import HistoryRow from "./HistoryRow";
import type { LessonResult } from "./topicMap";

type Props = {
    lessons: Lesson[];
    results: LessonResult[];
    subjects: Student["subjects"];
};

function LessonHistory({ lessons, results, subjects }: Props) {
    const { t } = useTranslation();

    return (
        <div className="[--columns:minmax(0,28fr)_minmax(0,34fr)_minmax(0,25fr)_9.5rem] @4xl:overflow-hidden @4xl:rounded-xl @4xl:border @4xl:bg-card">
            <div
                aria-hidden
                className="hidden h-10 grid-cols-(--columns) items-center gap-x-4 bg-background px-6 text-xs font-medium text-muted-foreground @4xl:grid"
            >
                <span>{t("studentCard.lesson")}</span>
                <span>{t("studentCard.topics")}</span>
                <span>{t("menu.materials")}</span>
            </div>
            <ul className="space-y-2 @4xl:space-y-0">
                {lessons.map((lesson) => (
                    <HistoryRow
                        key={lesson.id}
                        lesson={lesson}
                        topics={results.find(({ id }) => id === lesson.id)?.topics}
                        subject={
                            subjects.length > 1
                                ? subjects.find(({ id }) => id === lesson.subject_id)?.name
                                : undefined
                        }
                    />
                ))}
            </ul>
        </div>
    );
}

export default LessonHistory;
