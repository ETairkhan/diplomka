import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { Lesson, LessonReport } from "@/api/lessons";
import Badge from "@/components/Badge";
import { Button } from "@/components/ui/button";
import { formatDay } from "@/lib/dates";
import { getStatus } from "@/lib/status";

type Props = {
    lesson: Lesson;
    report?: LessonReport;
    about: string[];
};

function LessonCard({ lesson, report, about }: Props) {
    const { t } = useTranslation();
    const date = formatDay(lesson.lesson_date);
    const title = report?.title || t("studentCard.lessonOn", { date });
    const minutes = report && Math.round(report.duration_ms / 60_000);
    const statuses =
        report?.topics.flatMap(({ index }) => (index === null ? [] : getStatus(index))) ?? [];
    const learned = statuses.filter((status) => status === "green").length;
    const toReview = statuses.length - learned;

    return (
        <li className="flex flex-col rounded-xl border bg-card p-6 text-sm wrap-anywhere">
            <p className="text-xs text-muted-foreground">
                {[...about, minutes && t("myLessons.minutes", { value: minutes })]
                    .filter(Boolean)
                    .join(" · ")}
            </p>
            <h3 className="mt-1 text-base font-semibold">{title}</h3>
            {report?.summary && <p className="mt-2 text-slate-600">{report.summary}</p>}
            <div className="mt-auto pt-4">
                {statuses.length > 0 && (
                    <p className="mb-4 flex flex-wrap gap-2">
                        {toReview > 0 && (
                            <Badge color="yellow" plain>
                                {t("myLessons.toReview", { value: toReview })}
                            </Badge>
                        )}
                        {learned > 0 && (
                            <Badge color="green" plain>
                                {t("myLessons.gotIt", { value: learned })}
                            </Badge>
                        )}
                    </p>
                )}
                <Button
                    asChild
                    className="h-10 w-full bg-accent text-primary hover:border-primary hover:bg-accent"
                >
                    <Link
                        to={"/student/lessons/" + lesson.id}
                        aria-label={t("lessons.reportNamed", { name: title, date })}
                    >
                        {t("lessons.report")}
                    </Link>
                </Button>
            </div>
        </li>
    );
}

export default LessonCard;
