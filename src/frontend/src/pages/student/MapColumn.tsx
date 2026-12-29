import { useId } from "react";
import { useTranslation } from "react-i18next";
import { formatDay } from "@/lib/dates";
import { statusFills, statusTexts } from "@/lib/status";
import type { Status } from "@/lib/status";
import type { MapTopic } from "@/pages/student-card/topicMap";

const borders = {
    red: "border-status-red/40",
    yellow: "border-status-yellow/50",
    green: "border-status-green/40",
};

const tracks = {
    red: "bg-status-red-bg",
    yellow: "bg-status-yellow-bg",
    green: "bg-status-green-bg",
};

type Props = {
    status: Status;
    topics: MapTopic[];
};

function MapColumn({ status, topics }: Props) {
    const { t } = useTranslation();
    const titleId = useId();

    return (
        <section aria-labelledby={titleId}>
            <h2 id={titleId} className="mb-4 flex items-center gap-2.5 font-medium">
                <span className={"size-2.5 shrink-0 rounded-full " + statusFills[status]} />
                {t("myLessons.status_" + status)}{" "}
                <span className="text-[13px] font-normal text-muted-foreground">
                    {topics.length}
                </span>
            </h2>
            {topics.length === 0 ? (
                <p className="text-[13px] text-muted-foreground">{t("myMap.nothing")}</p>
            ) : (
                <ul className="space-y-3">
                    {topics.map(({ id, title, index, date }) => {
                        // Rounded down, so that 79.9 does not become a green 80.
                        const percent = Math.floor(index);
                        return (
                            <li
                                key={id}
                                className={"rounded-xl border bg-card p-5 pb-4 " + borders[status]}
                            >
                                <div className="flex items-baseline justify-between gap-3">
                                    <h3 className="min-w-0 text-[15px] leading-5 font-medium wrap-anywhere">
                                        {title}
                                    </h3>
                                    <p
                                        className={
                                            "font-medium whitespace-nowrap " + statusTexts[status]
                                        }
                                    >
                                        {t("common.percent", { value: percent })}
                                    </p>
                                </div>
                                <div className={"mt-3 h-1.5 rounded-full " + tracks[status]}>
                                    <div
                                        className={"h-full rounded-full " + statusFills[status]}
                                        style={{ width: percent + "%" }}
                                    />
                                </div>
                                <p className="mt-2.5 text-xs text-muted-foreground">
                                    {t("myMap.lastTime", { date: formatDay(date) })}
                                </p>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}

export default MapColumn;
