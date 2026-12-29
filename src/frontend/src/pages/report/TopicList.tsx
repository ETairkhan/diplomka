import { useTranslation } from "react-i18next";
import { Info, ListChecks } from "lucide-react";
import type { AssessedTopic } from "@/api/lessons";
import EmptyState from "@/components/EmptyState";
import TopicCard from "./TopicCard";

const order = ["not_learned", "partly_learned", "learned", "not_assessed"];

type Props = {
    topics: AssessedTopic[];
    onSaved: (message: string) => void;
};

function TopicList({ topics, onSaved }: Props) {
    const { t } = useTranslation();
    // The order does not depend on the teacher's answers, so a checked topic keeps its place.
    const discussed = topics
        .filter((topic) => topic.discussed)
        .sort((a, b) => order.indexOf(a.model_status) - order.indexOf(b.model_status));
    const others = topics.filter((topic) => !topic.discussed);

    return (
        <section className="space-y-4">
            <h2 className="sr-only">{t("studentCard.topics")}</h2>
            {discussed.length === 0 ? (
                <EmptyState icon={ListChecks} title="report.noTopics" text="report.noTopicsText" />
            ) : (
                <>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-accent px-4 py-3 text-[13px] leading-5 text-blue-800">
                        <p className="flex flex-[1_1_16rem] gap-2.5">
                            <Info className="mt-0.5 size-4 shrink-0 text-primary" />
                            {t("report.hint")}
                        </p>
                        <p className="font-medium whitespace-nowrap">
                            {t("report.checked", {
                                done: discussed.filter(({ confirmed_at }) => confirmed_at).length,
                                total: discussed.length,
                            })}
                        </p>
                    </div>
                    <ul className="space-y-4">
                        {discussed.map((topic) => (
                            <TopicCard key={topic.topic_id} topic={topic} onSaved={onSaved} />
                        ))}
                    </ul>
                </>
            )}
            {others.length > 0 && (
                <p className="text-[13px] leading-5 wrap-anywhere text-muted-foreground">
                    {t("report.notDiscussed", {
                        topics: others.map(({ title }) => title).join(", "),
                    })}
                </p>
            )}
        </section>
    );
}

export default TopicList;
