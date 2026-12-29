import { useId } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { Lesson, LessonReport } from "@/api/lessons";
import { Button } from "@/components/ui/button";
import { formatDay } from "@/lib/dates";
import { getStatus, statusFills, statusTexts } from "@/lib/status";
import { buildMap } from "@/pages/student-card/topicMap";

type Props = {
    report: Lesson & LessonReport;
    isLatest: boolean;
};

function LastLesson({ report, isLatest }: Props) {
    const { t } = useTranslation();
    const titleId = useId();
    const topics = buildMap([report]).reverse();

    return (
        <section
            aria-labelledby={titleId}
            className="flex flex-col rounded-xl border bg-card p-4 md:p-6"
        >
            <h2 id={titleId} className="text-[13px] text-muted-foreground">
                {t(isLatest ? "parent.lastLesson" : "parent.lastReport", {
                    date: formatDay(report.lesson_date),
                })}
            </h2>
            <p className="mt-2 text-[15px] leading-6 wrap-anywhere md:text-[17px]">
                {report.summary}
            </p>
            {topics.length > 0 && (
                <ul className="mt-3 space-y-2.5 text-sm text-slate-700">
                    {topics.map(({ id, title, index }) => {
                        const status = getStatus(index);
                        return (
                            <li key={id} className="flex gap-2.5">
                                <span
                                    className={
                                        "mt-1.5 size-2.5 shrink-0 rounded-full " +
                                        statusFills[status]
                                    }
                                />
                                <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 wrap-anywhere">
                                    {title}{" "}
                                    <span
                                        className={
                                            "text-xs font-medium whitespace-nowrap " +
                                            statusTexts[status]
                                        }
                                    >
                                        {t("parent.status_" + status)}
                                    </span>
                                </span>
                            </li>
                        );
                    })}
                </ul>
            )}
            <div className="mt-auto pt-5">
                <Button asChild className="h-10 w-full px-4 md:w-auto">
                    <Link to={`/parent/reports/${report.id}?child=${report.student_id}`}>
                        {t("lessons.report")}
                    </Link>
                </Button>
            </div>
        </section>
    );
}

export default LastLesson;
