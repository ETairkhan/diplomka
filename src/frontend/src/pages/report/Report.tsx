import { Link, Navigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { CircleAlert, Clock, FileText } from "lucide-react";
import { getLessonAnalysis } from "@/api/lessons";
import { getStudents } from "@/api/students";
import Breadcrumbs from "@/components/Breadcrumbs";
import EmptyState from "@/components/EmptyState";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { formatDay } from "@/lib/dates";
import LessonBadge from "@/pages/lessons/LessonBadge";
import useLessons from "@/pages/lessons/useLessons";
import LessonNotes from "./LessonNotes";
import TopicList from "./TopicList";

function Report() {
    const { t } = useTranslation();
    const { lessonId = "" } = useParams();
    const lessons = useLessons();
    const students = useQuery({ queryKey: ["students"], queryFn: getStudents });
    const lesson = lessons.data?.find(({ id }) => id === lessonId);
    const isReady = lesson?.status === "completed";
    const analysis = useQuery({
        queryKey: ["results", lessonId],
        queryFn: () => getLessonAnalysis(lessonId),
        enabled: isReady,
    });

    if (lessons.data && !lesson) {
        return <Navigate to="/teacher/lessons" replace />;
    }
    if (!lesson || !students.data) {
        return (
            <LoadState
                failed={lessons.isError || students.isError}
                onRetry={() => {
                    lessons.refetch();
                    students.refetch();
                }}
            />
        );
    }

    const student = students.data.find(({ id }) => id === lesson.student_id);
    const subject = student?.subjects.find(({ id }) => id === lesson.subject_id);
    const name = student?.full_name ?? t("lessons.formerStudent");
    const date = formatDay(lesson.lesson_date);

    return (
        <>
            <Breadcrumbs
                to="/teacher/lessons"
                parent={t("menu.lessons")}
                current={name + ", " + date}
            />
            <PageHeader
                title={(subject?.name ?? t("studentCard.lesson")) + " · " + date}
                subtitle={t("report.about", {
                    name,
                    language: t("lessons.language_" + lesson.language).toLowerCase(),
                })}
                badge={!isReady && <LessonBadge lesson={lesson} />}
            >
                {isReady && (
                    <Button asChild variant="outline" className="h-10 gap-2 px-4">
                        <Link to="transcript">
                            <FileText />
                            {t("studentCard.transcript")}
                        </Link>
                    </Button>
                )}
            </PageHeader>
            {lesson.status === "failed" ? (
                <EmptyState icon={CircleAlert} title="report.failed" text="report.failedText" />
            ) : !isReady ? (
                <EmptyState icon={Clock} title="report.notReady" text="report.notReadyText" />
            ) : !analysis.data ? (
                <LoadState failed={analysis.isError} onRetry={() => analysis.refetch()} />
            ) : (
                <div className="@container">
                    <div className="grid items-start gap-6 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,360px)] @4xl:gap-8">
                        <TopicList topics={analysis.data.topics} />
                        <LessonNotes analysis={analysis.data} />
                    </div>
                </div>
            )}
        </>
    );
}

export default Report;
