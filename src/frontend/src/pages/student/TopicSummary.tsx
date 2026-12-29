import { useId } from "react";
import { useTranslation } from "react-i18next";
import { statusFills } from "@/lib/status";
import { countTopics } from "@/pages/student-card/topicMap";
import type { MapTopic } from "@/pages/student-card/topicMap";
import TopicBar from "./TopicBar";

type Props = {
    topics: MapTopic[];
};

function TopicSummary({ topics }: Props) {
    const { t } = useTranslation();
    const titleId = useId();
    const counts = countTopics(topics);
    const [green] = counts;

    return (
        <section aria-labelledby={titleId} className="rounded-xl border bg-card p-6">
            <h2 id={titleId} className="text-[13px] text-muted-foreground">
                {t("myLessons.topics")}
            </h2>
            <p className="mt-1 flex flex-wrap items-baseline gap-x-3">
                <span className="text-3xl font-bold">
                    {t("myLessons.learnedOf", { learned: green.count, total: topics.length })}
                </span>{" "}
                <span className="text-[13px] text-status-green-text">
                    {t("myLessons.learned", { count: green.count })}
                </span>
            </p>
            <div className="mt-3">
                <TopicBar counts={[...counts].reverse()} />
            </div>
            <ul className="mt-4 space-y-2 text-[13px] text-slate-600">
                {counts.map(({ status, count }) => (
                    <li key={status} className="flex items-center gap-2.5">
                        <span className={"size-2 rounded-full " + statusFills[status]} />
                        {t("myLessons.status_" + status)}
                        <span className="ml-auto font-medium text-foreground">{count}</span>
                    </li>
                ))}
            </ul>
        </section>
    );
}

export default TopicSummary;
