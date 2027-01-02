import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Check, CircleAlert } from "lucide-react";
import type { MapTopic } from "@/pages/student-card/topicMap";

const groups = {
    learned: { Icon: Check, color: "bg-status-green-bg text-status-green" },
    toReview: { Icon: CircleAlert, color: "bg-status-yellow-bg text-status-yellow" },
};

type Props = {
    group: keyof typeof groups;
    topics: MapTopic[];
};

function TopicGroup({ group, topics }: Props) {
    const { t } = useTranslation();
    const titleId = useId();
    const { Icon, color } = groups[group];

    if (topics.length === 0) {
        return null;
    }

    return (
        <section
            aria-labelledby={titleId}
            className="rounded-xl border bg-card px-4 pt-4 pb-1 md:px-6 md:pt-5"
        >
            <h2 id={titleId} className="mb-4 flex items-center gap-2.5 font-semibold">
                <span
                    className={
                        "flex size-6 shrink-0 items-center justify-center rounded-full " + color
                    }
                >
                    <Icon className="size-3.5" />
                </span>
                {t("lessonReport." + group)}
            </h2>
            <ul className="divide-y divide-muted border-t border-muted">
                {topics.map(({ id, title, advice }) => (
                    <li key={id} className="py-3.5 wrap-anywhere">
                        <h3 className="text-[15px] leading-5 font-medium">{title}</h3>
                        {advice && <p className="mt-1.5 text-sm text-slate-600">{advice}</p>}
                    </li>
                ))}
            </ul>
        </section>
    );
}

export default TopicGroup;
