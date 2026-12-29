import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { MapIcon } from "lucide-react";
import EmptyState from "@/components/EmptyState";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import { getStatus } from "@/lib/status";
import MapColumn from "./MapColumn";
import MapLegend from "./MapLegend";
import SubjectSelect from "./SubjectSelect";
import useProgress from "./useProgress";

function MyMap() {
    const { t } = useTranslation();
    const [params] = useSearchParams();
    const { subjects, reports, topics, failed, retry } = useProgress();

    if (!subjects || !reports) {
        return <LoadState failed={failed} onRetry={retry} />;
    }

    const chosen = subjects.find(({ id }) => id === params.get("subject")) ?? subjects[0];
    const shown = topics.filter(({ subjectId }) => subjectId === chosen?.id);

    return (
        <div className="@container">
            <PageHeader title={t("menu.knowledgeMap")} subtitle={t("myMap.subtitle")}>
                {chosen && <SubjectSelect subjects={subjects} selected={chosen.id} />}
            </PageHeader>
            {shown.length === 0 ? (
                <EmptyState icon={MapIcon} title="studentCard.noMap" text="studentCard.noMapText" />
            ) : (
                <>
                    <div className="grid gap-x-4 gap-y-8 @2xl:grid-cols-3 @4xl:gap-x-6">
                        {(["red", "yellow", "green"] as const).map((status) => (
                            <MapColumn
                                key={status}
                                status={status}
                                topics={shown.filter(({ index }) => getStatus(index) === status)}
                            />
                        ))}
                    </div>
                    <div className="mt-8">
                        <MapLegend text={t("myMap.legend")} />
                    </div>
                </>
            )}
        </div>
    );
}

export default MyMap;
