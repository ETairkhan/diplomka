import { useTranslation } from "react-i18next";
import { formatDay, monthAgo } from "@/lib/dates";
import { getStatus } from "@/lib/status";
import SummaryCard from "./SummaryCard";
import { averageIndex, buildMap } from "./topicMap";
import type { LessonResult, MapTopic } from "./topicMap";

const changeFormat = new Intl.NumberFormat("ru", { signDisplay: "exceptZero" });

const changeColors: Record<number, string> = {
    [-1]: "text-status-red-text",
    0: "text-muted-foreground",
    1: "text-status-green-text",
};

type Props = {
    topics: MapTopic[];
    results: LessonResult[];
};

function Summary({ topics, results }: Props) {
    const { t } = useTranslation();
    const index = averageIndex(topics);
    const before = buildMap(results.filter(({ lesson_date }) => lesson_date <= monthAgo()));
    const change = index - averageIndex(before);
    const weak = topics.filter((topic) => getStatus(topic.index) === "red");

    return (
        <div className="grid gap-4 @2xl:grid-cols-3 @2xl:gap-6">
            <SummaryCard label={t("students.index")} value={t("common.percent", { value: index })}>
                {before.length > 0 && (
                    <p className={changeColors[Math.sign(change)]}>
                        {t("studentCard.perMonth", { value: changeFormat.format(change) })}
                    </p>
                )}
            </SummaryCard>
            <SummaryCard
                label={t("status.red")}
                value={t("subjects.topics", { count: weak.length })}
            >
                <p className="line-clamp-2 text-status-red-text">
                    {weak.map(({ title }) => title).join(", ")}
                </p>
            </SummaryCard>
            <SummaryCard
                label={t("students.lastLesson")}
                value={formatDay(results[0].lesson_date)}
            />
        </div>
    );
}

export default Summary;
