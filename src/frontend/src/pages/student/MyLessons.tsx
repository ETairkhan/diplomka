import { useTranslation } from "react-i18next";
import { CirclePlay } from "lucide-react";
import { useUser } from "@/auth/auth-context";
import EmptyState from "@/components/EmptyState";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import { firstName } from "@/lib/names";
import LessonFeed from "./LessonFeed";
import ReviewList from "./ReviewList";
import TopicSummary from "./TopicSummary";
import useProgress from "./useProgress";

function MyLessons() {
    const { t } = useTranslation();
    const user = useUser();
    const { subjects, lessons, reports, topics, failed, retry } = useProgress();

    if (!subjects || !lessons) {
        return <LoadState failed={failed} onRetry={retry} />;
    }

    return (
        <div className="@container">
            <PageHeader
                title={t("myLessons.hello", { name: firstName(user.full_name) })}
                subtitle={subjects
                    .map(({ name, teacher_name }) =>
                        teacher_name
                            ? t("myLessons.subject", { subject: name, teacher: teacher_name })
                            : name
                    )
                    .join(", ")}
            />
            {lessons.length === 0 ? (
                <EmptyState icon={CirclePlay} title="lessons.empty" text="myLessons.emptyText" />
            ) : (
                <>
                    {!reports && <LoadState failed={failed} onRetry={retry} />}
                    {topics.length > 0 && (
                        <div className="mb-8 grid gap-4 @4xl:grid-cols-[minmax(0,1fr)_23rem] @4xl:gap-6">
                            <ReviewList topics={topics} />
                            <TopicSummary topics={topics} />
                        </div>
                    )}
                    <LessonFeed lessons={lessons} reports={reports ?? []} subjects={subjects} />
                </>
            )}
        </div>
    );
}

export default MyLessons;
