import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import MapRow from "./MapRow";
import type { MapTopic } from "./topicMap";

type Props = {
    subject: string;
    topics: MapTopic[];
};

function KnowledgeMap({ subject, topics }: Props) {
    const { t } = useTranslation();
    const titleId = useId();

    if (topics.length === 0) {
        return null;
    }

    return (
        <section className="overflow-hidden rounded-xl border bg-card">
            <div className="px-4 pt-5 pb-4 md:px-6">
                <h2 id={titleId} className="font-semibold">
                    {t("studentCard.map", { subject })}
                </h2>
                <p className="mt-1 text-[13px] text-muted-foreground">{t("studentCard.legend")}</p>
            </div>
            <Table aria-labelledby={titleId}>
                <TableHeader>
                    <TableRow>
                        <TableHead>{t("topics.name")}</TableHead>
                        <TableHead className="hidden w-55 @4xl:table-cell">
                            {t("topics.status")}
                        </TableHead>
                        <TableHead className="w-26 @xs:w-32 @4xl:w-50">
                            {t("studentCard.index")}
                        </TableHead>
                        <TableHead className="hidden w-40 @4xl:table-cell">
                            {t("studentCard.change")}
                        </TableHead>
                        <TableHead className="hidden w-41 @4xl:table-cell">
                            {t("studentCard.lastReview")}
                        </TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {topics.map((topic) => (
                        <MapRow key={topic.id} topic={topic} />
                    ))}
                </TableBody>
            </Table>
        </section>
    );
}

export default KnowledgeMap;
