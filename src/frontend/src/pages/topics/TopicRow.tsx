import { useTranslation } from "react-i18next";
import { FileText, Pencil, PenLine } from "lucide-react";
import { updateTopic } from "@/api/topics";
import type { Topic } from "@/api/topics";
import Badge from "@/components/Badge";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import DeleteTopic from "./DeleteTopic";
import TopicDialog from "./TopicDialog";

type Props = {
    topic: Topic;
    fileName?: string;
    disabled: boolean;
    onConfirm: () => void;
    focusList: () => void;
};

function TopicRow({ topic, fileName, disabled, onConfirm, focusList }: Props) {
    const { t } = useTranslation();
    const { name, description, location } = topic;
    const origin = topic.source_material_id ? "topics.replacedFile" : "topics.custom";
    const source = fileName ?? t(origin);
    const Icon = topic.source_material_id ? FileText : PenLine;

    return (
        <TableRow>
            <TableCell>
                <p className="font-medium wrap-anywhere text-foreground">{name}</p>
                {description && (
                    <p className="mt-0.5 text-xs wrap-anywhere text-muted-foreground">
                        {description}
                    </p>
                )}
                <p className="mt-1.5 text-xs wrap-anywhere text-slate-600 @3xl:hidden">
                    {location ? `${source} · ${location}` : source}
                </p>
            </TableCell>
            <TableCell className="hidden text-[13px] @3xl:table-cell">
                <div className="flex gap-1.5">
                    <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 wrap-anywhere">
                        {source}
                        {location && <p className="text-xs text-muted-foreground">{location}</p>}
                    </div>
                </div>
            </TableCell>
            <TableCell>
                <div className="flex flex-col items-start gap-2 @3xl:flex-row @3xl:items-center">
                    {topic.status === "confirmed" ? (
                        <Badge color="green">{t("topics.confirmed")}</Badge>
                    ) : (
                        <>
                            <Badge color="yellow">{t("topics.new")}</Badge>
                            <Button
                                aria-label={t("topics.confirmNamed", { name })}
                                disabled={disabled}
                                onClick={onConfirm}
                                className="h-10 bg-accent px-3.5 text-[13px] text-primary hover:bg-blue-100"
                            >
                                {t("topics.confirm")}
                            </Button>
                        </>
                    )}
                    <div className="-ml-3 flex @3xl:-mr-3 @3xl:ml-auto">
                        <TopicDialog
                            topic={topic}
                            onSave={(values) => updateTopic(topic.id, values)}
                        >
                            <Button
                                variant="ghost"
                                aria-label={t("topics.editNamed", { name })}
                                className="size-10 text-slate-600"
                            >
                                <Pencil />
                            </Button>
                        </TopicDialog>
                        <DeleteTopic topic={topic} onClose={focusList} />
                    </div>
                </div>
            </TableCell>
        </TableRow>
    );
}

export default TopicRow;
