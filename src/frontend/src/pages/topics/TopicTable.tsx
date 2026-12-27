import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Material } from "@/api/materials";
import type { Topic } from "@/api/topics";
import TableCheckbox from "@/components/TableCheckbox";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import SelectionBar from "./SelectionBar";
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
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const selected = topics.filter(({ id }) => selectedIds.includes(id));

    function toggle(id: string) {
        setSelectedIds((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]));
    }

    if (topics.length === 0) {
        return (
            <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
                {t("topics.nothing")}
            </p>
        );
    }

    return (
        <>
            {selected.length > 0 && (
                <SelectionBar
                    topics={selected}
                    onClear={() => setSelectedIds([])}
                    focusList={focusList}
                />
            )}
            <section className="@container overflow-hidden rounded-xl border bg-card">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead className="w-10 md:w-14">
                                <TableCheckbox
                                    label={t("topics.selectAll")}
                                    checked={selected.length === topics.length}
                                    partly={selected.length > 0 && selected.length < topics.length}
                                    onChange={(event) =>
                                        setSelectedIds(
                                            event.target.checked ? topics.map(({ id }) => id) : []
                                        )
                                    }
                                />
                            </TableHead>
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
                                selected={selected.includes(topic)}
                                onSelect={() => toggle(topic.id)}
                                onConfirm={() => onConfirm(topic)}
                                focusList={focusList}
                            />
                        ))}
                    </TableBody>
                </Table>
            </section>
        </>
    );
}

export default TopicTable;
