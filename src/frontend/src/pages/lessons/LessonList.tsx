import { useRef } from "react";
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
    const list = useRef<HTMLDivElement>(null);

    // A restarted lesson loses its button and can leave the tab, the keyboard goes on from the list.
    function focusList() {
        list.current?.focus({ preventScroll: true });
    }

    return (
        <div
            ref={list}
            tabIndex={-1}
            className="outline-none [--columns:minmax(0,29fr)_minmax(0,13fr)_minmax(0,15fr)_minmax(0,53fr)] @2xl:overflow-hidden @2xl:rounded-xl @2xl:border @2xl:bg-card"
        >
            <div
                aria-hidden
                className="hidden h-10 grid-cols-(--columns) items-center bg-background px-6 text-xs font-medium text-muted-foreground @2xl:grid"
            >
                <span>{t("roles.student")}</span>
                <span>{t("lessons.date")}</span>
                <span>{t("lessons.language")}</span>
                <span>{t("lessons.status")}</span>
            </div>
            {lessons.length === 0 && (
                <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground @2xl:rounded-none @2xl:border-x-0 @2xl:border-b-0">
                    {t("lessons.nothing")}
                </p>
            )}
            <ul className="space-y-2 @2xl:space-y-0">
                {lessons.map((lesson) => (
                    <LessonRow
                        key={lesson.id}
                        lesson={lesson}
                        student={students.find(({ id }) => id === lesson.student_id)}
                        focusList={focusList}
                    />
                ))}
            </ul>
        </div>
    );
}

export default LessonList;
