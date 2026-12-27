import { useTranslation } from "react-i18next";
import type { Material } from "@/api/materials";
import type { Topic } from "@/api/topics";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import TopicRow from "./TopicRow";

type Props = {
    topics: Topic[];
    files: Material[];
    disabled: boolean;
    onConfirm: (topic: Topic) => void;
    focusList: () => void;
};

function TopicTable({ topics, files, disabled, onConfirm, focusList }: Props) {
    const { t } = useTranslation();

    if (topics.length === 0) {
        return (
            <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
                {t("topics.nothing")}
            </p>
        );
    }

    return (
        <section className="@container overflow-hidden rounded-xl border bg-card">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>{t("topics.name")}</TableHead>
                        <TableHead className="hidden w-55 @3xl:table-cell">
                            {t("topics.source")}
                        </TableHead>
                        <TableHead className="w-36 @3xl:w-75">{t("topics.status")}</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {topics.map((topic) => (
                        <TopicRow
                            key={topic.id}
                            topic={topic}
                            fileName={
                                files.find((file) => file.id === topic.source_material_id)
                                    ?.file_name
                            }
                            disabled={disabled}
                            onConfirm={() => onConfirm(topic)}
                            focusList={focusList}
                        />
                    ))}
                </TableBody>
            </Table>
        </section>
    );
}

export default TopicTable;
