import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CirclePlay, MapIcon } from "lucide-react";
import { getLessonAnalysis } from "@/api/lessons";
import type { Student } from "@/api/students";
import EmptyState from "@/components/EmptyState";
import LoadState from "@/components/LoadState";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import useLessons from "@/pages/lessons/useLessons";
import KnowledgeMap from "./KnowledgeMap";
import LessonHistory from "./LessonHistory";
import Summary from "./Summary";
import { buildMap } from "./topicMap";
import useResults from "./useResults";

type Props = {
    student: Student;
};

function StudentProgress({ student }: Props) {
    const { t } = useTranslation();
    const [params, setParams] = useSearchParams();
    const allLessons = useLessons();
    const lessons = allLessons.data?.filter(({ student_id }) => student_id === student.id);
    const results = useResults("results", ({ id }) => getLessonAnalysis(id), lessons);

    if (!lessons) {
        return <LoadState failed={allLessons.isError} onRetry={() => allLessons.refetch()} />;
    }

    // Lessons of a subject the student no longer takes stay in the history only.
    const current = (results.data ?? []).filter(({ subject_id }) =>
        student.subjects.some(({ id }) => id === subject_id)
    );
    const topics = buildMap(current);

    return (
        <Tabs
            value={params.get("tab") === "lessons" ? "lessons" : "map"}
            onValueChange={(tab) => setParams({ tab }, { replace: true })}
            className="@container"
        >
            <TabsList className="mb-6">
                <TabsTrigger value="map">{t("menu.knowledgeMap")}</TabsTrigger>
                <TabsTrigger value="lessons">
                    {t("menu.lessons")}{" "}
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">
                        {lessons.length}
                    </span>
                </TabsTrigger>
            </TabsList>
            {!results.data && (
                <LoadState failed={results.isError} onRetry={() => results.refetch()} />
            )}
            <TabsContent value="map">
                {results.data && topics.length === 0 && (
                    <EmptyState
                        icon={MapIcon}
                        title="studentCard.noMap"
                        text="studentCard.noMapText"
                    />
                )}
                {topics.length > 0 && (
                    <div className="space-y-6">
                        <Summary topics={topics} results={current} />
                        {student.subjects.map(({ id, name }) => (
                            <KnowledgeMap
                                key={id}
                                subject={name}
                                topics={topics.filter(({ subjectId }) => subjectId === id)}
                            />
                        ))}
                    </div>
                )}
            </TabsContent>
            <TabsContent value="lessons">
                {lessons.length === 0 ? (
                    <EmptyState icon={CirclePlay} title="lessons.empty" text="lessons.emptyText" />
                ) : (
                    <LessonHistory
                        lessons={lessons}
                        results={results.data ?? []}
                        subjects={student.subjects}
                    />
                )}
            </TabsContent>
        </Tabs>
    );
}

export default StudentProgress;
