import { useTranslation } from "react-i18next";
import type { Lesson } from "@/api/lessons";
import type { Student } from "@/api/students";
import LessonRow from "./LessonRow";

type Props = {
    lessons: Lesson[];
    students: Student[];
};

function LessonList({ lessons, students }: Props) {
    const { t } = useTranslation();

    if (lessons.length === 0) {
        return (
            <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
                {t("lessons.nothing")}
            </p>
        );
    }

    return (
        <div className="[--columns:minmax(0,29fr)_minmax(0,13fr)_minmax(0,15fr)_minmax(0,53fr)] @2xl:overflow-hidden @2xl:rounded-xl @2xl:border @2xl:bg-card">
            <div
                aria-hidden
                className="hidden h-10 grid-cols-(--columns) items-center bg-background px-6 text-xs font-medium text-muted-foreground @2xl:grid"
            >
                <span>{t("roles.student")}</span>
                <span>{t("lessons.date")}</span>
                <span>{t("lessons.language")}</span>
                <span>{t("lessons.status")}</span>
            </div>
            <ul className="space-y-2 @2xl:space-y-0">
                {lessons.map((lesson) => (
                    <LessonRow
                        key={lesson.id}
                        lesson={lesson}
                        student={students.find(({ id }) => id === lesson.student_id)}
                    />
                ))}
            </ul>
        </div>
    );
}

export default LessonList;
