import { useTranslation } from "react-i18next";
import type { Lesson } from "@/api/lessons";
import type { Student } from "@/api/students";
import Badge from "@/components/Badge";
import Person from "@/components/Person";
import { formatDay } from "@/lib/dates";
import StepDots from "./StepDots";
import { isInProgress, STEP_COUNT, stepOf } from "./steps";

type Props = {
    lesson: Lesson;
    student?: Student;
};

function LessonRow({ lesson, student }: Props) {
    const { t } = useTranslation();
    const { status, error_message } = lesson;
    const failed = status === "failed";
    const step = stepOf(lesson);
    const stage = t("lessons.step_" + (status === "uploaded" ? "waiting" : step));
    const error = t("lessons.failedAt", { stage });
    const date = formatDay(lesson.lesson_date);
    const language = t("lessons.language_" + lesson.language);

    return (
        <li
            className={
                "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-4 rounded-xl border bg-card p-4 text-sm text-slate-700 @2xl:min-h-18 @2xl:grid-cols-(--columns) @2xl:gap-x-0 @2xl:rounded-none @2xl:border-x-0 @2xl:border-b-0 @2xl:border-muted @2xl:px-6 @2xl:py-3 " +
                (failed ? "border-red-300" : "")
            }
        >
            <Person
                name={student?.full_name ?? t("lessons.formerStudent")}
                note={
                    <>
                        <span className="lowercase @2xl:hidden">
                            {date} · {language}
                        </span>
                        <span className="hidden @2xl:inline">
                            {student?.subjects.find(({ id }) => id === lesson.subject_id)?.name}
                        </span>
                    </>
                }
            />
            <p className="hidden @2xl:block">{date}</p>
            <p className="hidden @2xl:block">{language}</p>
            <div className={status === "completed" ? "" : "@2xl:hidden"}>
                <Badge color={failed ? "red" : status === "completed" ? "green" : "blue"}>
                    {isInProgress(lesson) ? stage : t("lessons.tab_" + status)}
                </Badge>
            </div>
            {status !== "completed" && (
                <div className="col-span-2 flex items-center gap-3 text-xs @2xl:col-span-1 @2xl:flex-col @2xl:items-start @2xl:gap-2">
                    <div className={failed ? "hidden @2xl:block" : ""}>
                        <StepDots step={step} failed={failed} />
                    </div>
                    {failed ? (
                        <p className="wrap-anywhere text-status-red-text">
                            {error_message ? `${error}: ${error_message}` : error}
                        </p>
                    ) : (
                        <p className="text-muted-foreground @2xl:text-primary">
                            <span className="hidden @2xl:inline">{stage} · </span>
                            {t("lessons.stepOf", { step, total: STEP_COUNT })}
                        </p>
                    )}
                </div>
            )}
        </li>
    );
}

export default LessonRow;
