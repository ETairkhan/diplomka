import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { RefreshCw } from "lucide-react";
import type { Student } from "@/api/students";
import { formatDay } from "@/lib/dates";
import StepDots from "./StepDots";
import { isInProgress, STEP_COUNT, stepOf } from "./steps";
import useLessons from "./useLessons";

type Props = {
    students: Student[];
};

function ProcessingBanner({ students }: Props) {
    const { t } = useTranslation();
    const lessons = useLessons().data?.filter(isInProgress) ?? [];

    if (lessons.length === 0) {
        return null;
    }

    const [lesson] = lessons;
    const step = stepOf(lesson);
    const student = students.find(({ id }) => id === lesson.student_id);

    return (
        <section className="mb-6 flex flex-wrap items-center gap-x-4 rounded-xl border border-blue-100 bg-accent px-4 py-2 text-sm md:gap-x-16 md:px-5">
            <p className="flex min-w-60 flex-1 items-center gap-3 py-2 font-medium wrap-anywhere text-blue-800">
                <RefreshCw className="size-5 shrink-0 text-primary" />
                {lessons.length > 1
                    ? t("lessons.inProgress", { count: lessons.length })
                    : t("lessons.oneInProgress", {
                          date: formatDay(lesson.lesson_date),
                          name: student?.full_name ?? t("lessons.formerStudent"),
                          stage: t("lessons.step_" + step),
                          step,
                          total: STEP_COUNT,
                      })}
            </p>
            {lessons.length === 1 && <StepDots step={step} failed={false} />}
            <Link
                to="/teacher/lessons"
                className="flex h-10 items-center text-[13px] font-medium text-primary hover:underline"
            >
                {t("lessons.all")}
            </Link>
        </section>
    );
}

export default ProcessingBanner;
