import { useTranslation } from "react-i18next";
import Section from "@/components/Section";
import SectionLink from "@/components/SectionLink";
import { statusFills } from "@/lib/status";
import { countTopics } from "@/pages/student-card/topicMap";
import type { MapTopic } from "@/pages/student-card/topicMap";
import TopicBar from "@/pages/student/TopicBar";

type Props = {
    topics: MapTopic[];
    childId: string;
};

function TopicsCard({ topics, childId }: Props) {
    const { t } = useTranslation();
    const counts = countTopics(topics);

    return (
        <Section
            title={t("parent.topics")}
            action={
                <SectionLink to={"/parent/map?child=" + childId}>
                    {t("menu.knowledgeMap")}
                </SectionLink>
            }
        >
            <div className="px-6 pt-6 pb-3">
                <TopicBar counts={counts} />
                <ul className="mt-3 divide-y divide-muted text-sm text-slate-700">
                    {counts.map(({ status, count }) => (
                        <li key={status} className="flex min-h-13 items-center gap-3">
                            <span
                                className={"size-2.5 shrink-0 rounded-full " + statusFills[status]}
                            />
                            {t("parent.status_" + status)}
                            <span className="ml-auto font-medium text-foreground">
                                {t("parent.topicCount", { count })}
                            </span>
                        </li>
                    ))}
                </ul>
            </div>
        </Section>
    );
}

export default TopicsCard;
