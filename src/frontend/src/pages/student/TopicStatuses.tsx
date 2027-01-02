import { useTranslation } from "react-i18next";
import Section from "@/components/Section";
import { getStatus, statusFills, statusTexts } from "@/lib/status";
import type { MapTopic } from "@/pages/student-card/topicMap";

type Props = {
    topics: MapTopic[];
    words: "myLessons" | "parent";
};

function TopicStatuses({ topics, words }: Props) {
    const { t } = useTranslation();

    return (
        <Section title={t("lessonReport.topics")}>
            <ul className="divide-y divide-muted px-6">
                {topics.map(({ id, title, index }) => {
                    const status = getStatus(index);
                    return (
                        <li key={id} className="flex items-center justify-between gap-4 py-3">
                            <div className="min-w-0 wrap-anywhere">
                                <h3 className="text-sm font-medium">{title}</h3>
                                <p className={"mt-0.5 text-xs font-medium " + statusTexts[status]}>
                                    {t(words + ".status_" + status)}
                                </p>
                            </div>
                            <span
                                className={"size-2.5 shrink-0 rounded-full " + statusFills[status]}
                            />
                        </li>
                    );
                })}
            </ul>
        </Section>
    );
}

export default TopicStatuses;
