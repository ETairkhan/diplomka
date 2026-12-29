import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { CirclePlay } from "lucide-react";
import { getLessonReport } from "@/api/lessons";
import { getStudents } from "@/api/students";
import { useUser } from "@/auth/auth-context";
import EmptyState from "@/components/EmptyState";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import useLessons from "@/pages/lessons/useLessons";
import { buildMap } from "@/pages/student-card/topicMap";
import useResults from "@/pages/student-card/useResults";
import LessonFeed from "./LessonFeed";
import ReviewList from "./ReviewList";
import TopicSummary from "./TopicSummary";

function MyLessons() {
    const { t } = useTranslation();
    const user = useUser();
    const students = useQuery({ queryKey: ["students"], queryFn: getStudents });
    const lessons = useLessons();
    const reports = useResults("reports", getLessonReport, lessons.data);

    if (!lessons.data || !students.data) {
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

    const subjects = students.data.flatMap((student) => student.subjects);
    // Lessons of a subject the student no longer takes stay in the feed only.
    const current = (reports.data ?? []).filter(({ subject_id }) =>
        subjects.some(({ id }) => id === subject_id)
    );
    const topics = buildMap(current);

    return (
        <div className="@container">
            <PageHeader
                title={t("myLessons.hello", { name: user.full_name.split(" ")[0] })}
                subtitle={subjects
                    .map(({ name, teacher_name }) =>
                        teacher_name
                            ? t("myLessons.subject", { subject: name, teacher: teacher_name })
                            : name
                    )
                    .join(", ")}
            />
            {lessons.data.length === 0 ? (
                <EmptyState icon={CirclePlay} title="lessons.empty" text="myLessons.emptyText" />
            ) : (
                <>
                    {!reports.data && (
                        <LoadState failed={reports.isError} onRetry={() => reports.refetch()} />
                    )}
                    {topics.length > 0 && (
                        <div className="mb-8 grid gap-4 @4xl:grid-cols-[minmax(0,1fr)_23rem] @4xl:gap-6">
                            <ReviewList topics={topics} />
                            <TopicSummary topics={topics} />
                        </div>
                    )}
                    <LessonFeed
                        lessons={lessons.data}
                        reports={reports.data ?? []}
                        subjects={subjects}
                    />
                </>
            )}
        </div>
    );
}

export default MyLessons;
