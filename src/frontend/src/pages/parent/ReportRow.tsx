import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronRight, FileText } from "lucide-react";
import type { Lesson } from "@/api/lessons";
import { formatDay } from "@/lib/dates";
import { isInProgress } from "@/pages/lessons/steps";

type Props = {
    lesson: Lesson;
    title?: string;
    subject?: string;
};

function ReportRow({ lesson, title, subject }: Props) {
    const { t } = useTranslation();
    const date = formatDay(lesson.lesson_date);
    const note = [date, subject].filter(Boolean).join(" · ");

    if (lesson.status !== "completed") {
        return (
            <li className="flex min-h-16 items-center gap-4 py-2.5 text-sm text-slate-600">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                    <FileText className="size-4" />
                </span>
                <div>
                    <p>
                        {t(
                            "myLessons.title_" +
                                (isInProgress(lesson) ? "processing" : lesson.status)
                        )}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>
                </div>
            </li>
        );
    }

    return (
        <li>
            <Link
                to={`/parent/reports/${lesson.id}?child=${lesson.student_id}`}
                className="group flex min-h-16 items-center gap-4 py-2.5 text-sm"
            >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                    <FileText className="size-4" />
                </span>
                <div className="min-w-0 flex-1 wrap-anywhere">
                    <p className="font-medium group-hover:text-primary">
                        {title || t("studentCard.lessonOn", { date })}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </Link>
        </li>
    );
}

export default ReportRow;
