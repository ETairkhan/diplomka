import { useId } from "react";
import { useTranslation } from "react-i18next";
import type { Lesson, LessonReport } from "@/api/lessons";
import type { Student } from "@/api/students";
import { formatDay } from "@/lib/dates";
import LessonCard from "./LessonCard";
import PendingCard from "./PendingCard";

type Props = {
    lessons: Lesson[];
    reports: (Lesson & LessonReport)[];
    subjects: Student["subjects"];
};

function LessonFeed({ lessons, reports, subjects }: Props) {
    const { t } = useTranslation();
    const titleId = useId();

    return (
        <>
            <h2 id={titleId} className="mb-4 text-lg font-semibold">
                {t("menu.myLessons")}
            </h2>
            <ul
                aria-labelledby={titleId}
                className="grid gap-4 @2xl:grid-cols-2 @4xl:grid-cols-3 @4xl:gap-6"
            >
                {lessons.map((lesson) => {
                    const subject = subjects.find(({ id }) => id === lesson.subject_id)?.name;
                    const about = [formatDay(lesson.lesson_date)];
                    if (subject && subjects.length > 1) {
                        about.push(subject);
                    }
                    return lesson.status === "completed" ? (
                        <LessonCard
                            key={lesson.id}
                            lesson={lesson}
                            report={reports.find(({ id }) => id === lesson.id)}
                            about={about}
                        />
                    ) : (
                        <PendingCard key={lesson.id} lesson={lesson} about={about} />
                    );
                })}
            </ul>
        </>
    );
}

export default LessonFeed;
