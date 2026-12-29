import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Info, MapIcon } from "lucide-react";
import EmptyState from "@/components/EmptyState";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import { NativeSelect } from "@/components/ui/native-select";
import { getStatus } from "@/lib/status";
import MapColumn from "./MapColumn";
import useProgress from "./useProgress";

function MyMap() {
    const { t } = useTranslation();
    const [params, setParams] = useSearchParams();
    const { subjects, reports, topics, failed, retry } = useProgress();

    if (!subjects || !reports) {
        return <LoadState failed={failed} onRetry={retry} />;
    }

    const chosen = subjects.find(({ id }) => id === params.get("subject")) ?? subjects[0];
    const shown = topics.filter(({ subjectId }) => subjectId === chosen?.id);

    return (
        <div className="@container">
            <PageHeader title={t("menu.knowledgeMap")} subtitle={t("myMap.subtitle")}>
                {chosen && (
                    <NativeSelect
                        aria-label={t("students.subject")}
                        value={chosen.id}
                        onChange={(e) => setParams({ subject: e.target.value }, { replace: true })}
                        className="w-full rounded-lg bg-card sm:w-55"
                    >
                        {subjects.map(({ id, name }) => (
                            <option key={id} value={id}>
                                {name}
                            </option>
                        ))}
                    </NativeSelect>
                )}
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
                    <p className="mt-8 flex gap-2.5 rounded-lg bg-accent px-4 py-3 text-[13px] leading-5 text-blue-800">
                        <Info className="mt-0.5 size-4 shrink-0 text-primary" />
                        {t("myMap.legend")}
                    </p>
                </>
            )}
        </div>
    );
}

export default MyMap;
