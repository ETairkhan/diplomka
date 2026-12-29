import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { Lesson, LessonAnalysis } from "@/api/lessons";
import { formatDay } from "@/lib/dates";
import LessonBadge from "@/pages/lessons/LessonBadge";
import { STEP_COUNT, stepOf } from "@/pages/lessons/steps";
import TopicCounts from "./TopicCounts";

type Props = {
    lesson: Lesson;
    topics?: LessonAnalysis["topics"];
    subject?: string;
};

function HistoryRow({ lesson, topics, subject }: Props) {
    const { t } = useTranslation();
    const title = t("studentCard.lessonOn", { date: formatDay(lesson.lesson_date) });
    const language = t("lessons.language_" + lesson.language).toLowerCase();
    const report = "/teacher/lessons/" + lesson.id;
    const materials = topics?.flatMap(({ evidence }) =>
        evidence.flatMap(({ material }) => material?.file ?? [])
    );

    return (
        <li className="grid items-center gap-x-4 gap-y-3 rounded-xl border bg-card p-4 text-sm text-slate-700 @4xl:min-h-19 @4xl:grid-cols-(--columns) @4xl:rounded-none @4xl:border-x-0 @4xl:border-b-0 @4xl:border-muted @4xl:px-6 @4xl:py-3">
            <div>
                <p className="font-medium text-foreground">{title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                    {[subject, language].filter(Boolean).join(" · ")}
                </p>
            </div>
            {lesson.status === "completed" ? (
                <>
                    <div>{topics && <TopicCounts topics={topics} />}</div>
                    <p className="wrap-anywhere">{[...new Set(materials)].join(", ")}</p>
                    <div className="flex gap-x-6 text-[13px] font-medium text-primary @4xl:justify-end">
                        {[
                            { to: report + "/transcript", text: t("studentCard.transcript") },
                            { to: report, text: t("studentCard.report") },
                        ].map(({ to, text }) => (
                            <Link
                                key={to}
                                to={to}
                                aria-label={text + ", " + title.toLowerCase()}
                                className="flex h-10 items-center hover:underline"
                            >
                                {text}
                            </Link>
                        ))}
                    </div>
                </>
            ) : (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <LessonBadge lesson={lesson} />
                    {lesson.status !== "failed" &&
                        t("lessons.stepOf", { step: stepOf(lesson), total: STEP_COUNT })}
                </div>
            )}
        </li>
    );
}

export default HistoryRow;
