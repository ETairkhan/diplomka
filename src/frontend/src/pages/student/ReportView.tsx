import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CircleAlert, Clock, LockKeyhole } from "lucide-react";
import Breadcrumbs from "@/components/Breadcrumbs";
import EmptyState from "@/components/EmptyState";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import { formatDay } from "@/lib/dates";
import ReportBody from "./ReportBody";
import type useLessonReport from "./useLessonReport";
import whyNoReport from "./whyNoReport";

type Props = {
    found: ReturnType<typeof useLessonReport>;
    words: "myLessons" | "parent";
    list: { path: string; title: string };
    player?: ReactNode;
    children: ReactNode;
};

function ReportView({ found, words, list, player, children }: Props) {
    const { t } = useTranslation();
    const { lesson, isForeign, subjects, report, failed, retry } = found;

    if (isForeign) {
        return (
            <>
                <Breadcrumbs to={list.path} parent={list.title} current={t("studentCard.report")} />
                <EmptyState
                    icon={LockKeyhole}
                    title="lessonReport.noAccess"
                    text="lessonReport.noAccessText"
                />
            </>
        );
    }
    if (!lesson || !subjects) {
        return <LoadState failed={failed} onRetry={retry} />;
    }

    const date = formatDay(lesson.lesson_date);
    const subject = subjects.find(({ enrollment_id }) => enrollment_id === lesson.enrollment_id);
    const reason = whyNoReport(lesson, report);
    const about = [
        subject?.teacher_name && t("parent.teacher", { count: 1, names: subject.teacher_name }),
        report?.summary &&
            t("myLessons.minutes", { value: Math.round(report.duration_ms / 60_000) }),
    ];

    return (
        <>
            <Breadcrumbs to={list.path} parent={list.title} current={date} />
            <PageHeader
                title={(subject?.name ?? t("studentCard.lesson")) + " · " + date}
                subtitle={about.filter(Boolean).join(" · ")}
            />
            {reason ? (
                <EmptyState
                    icon={reason === "failed" || reason === "missing" ? CircleAlert : Clock}
                    title={"myLessons.title_" + reason}
                    text={"myLessons.text_" + reason}
                />
            ) : report ? (
                <>
                    {player}
                    <ReportBody report={{ ...lesson, ...report }} words={words}>
                        {children}
                    </ReportBody>
                </>
            ) : (
                <LoadState failed={failed} onRetry={retry} />
            )}
        </>
    );
}

export default ReportView;
