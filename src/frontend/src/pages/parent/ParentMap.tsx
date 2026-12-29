import { useOutletContext, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { MapIcon } from "lucide-react";
import type { Student } from "@/api/students";
import EmptyState from "@/components/EmptyState";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import { firstName } from "@/lib/names";
import MapLegend from "@/pages/student/MapLegend";
import SubjectSelect from "@/pages/student/SubjectSelect";
import useProgress from "@/pages/student/useProgress";
import TopicTable from "./TopicTable";

function ParentMap() {
    const { t } = useTranslation();
    const [params] = useSearchParams();
    const child = useOutletContext<Student>();
    const { subjects, reports, topics, failed, retry } = useProgress(child.id);
    const name = firstName(child.full_name);
    const title = t("menu.knowledgeMap") + " · " + name;

    if (!subjects || !reports) {
        return <LoadState failed={failed} onRetry={retry} />;
    }

    const chosen = subjects.find(({ id }) => id === params.get("subject")) ?? subjects[0];
    const shown = topics.filter(({ subjectId }) => subjectId === chosen?.id);

    return (
        <>
            <PageHeader title={title} subtitle={t("parent.mapSubtitle", { name })}>
                {subjects.length > 1 && <SubjectSelect subjects={subjects} selected={chosen.id} />}
            </PageHeader>
            {shown.length === 0 ? (
                <EmptyState icon={MapIcon} title="studentCard.noMap" text="studentCard.noMapText" />
            ) : (
                <div className="space-y-6">
                    <TopicTable label={title} topics={shown} />
                    <MapLegend text={t("parent.mapLegend", { name })} />
                </div>
            )}
        </>
    );
}

export default ParentMap;
