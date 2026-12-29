import { useTranslation } from "react-i18next";
import type { LessonAnalysis } from "@/api/lessons";
import { getStatus } from "@/lib/status";

const dots = {
    red: "bg-status-red",
    yellow: "bg-status-yellow",
    green: "bg-status-green",
};

type Props = {
    topics: LessonAnalysis["topics"];
};

function TopicCounts({ topics }: Props) {
    const { t } = useTranslation();
    const statuses = topics.flatMap(({ index }) => (index === null ? [] : getStatus(index)));

    if (statuses.length === 0) {
        return <p className="text-muted-foreground">{t("studentCard.notAssessed")}</p>;
    }

    return (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
            {(["red", "yellow", "green"] as const).map((color) => (
                <span key={color} className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className={"size-1.5 rounded-full " + dots[color]} />
                    {statuses.filter((status) => status === color).length}{" "}
                    {t("status." + color).toLowerCase()}
                </span>
            ))}
        </p>
    );
}

export default TopicCounts;
