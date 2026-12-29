import { useTranslation } from "react-i18next";
import IndexBar from "@/components/IndexBar";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { formatDay } from "@/lib/dates";
import type { MapTopic } from "@/pages/student-card/topicMap";

type Props = {
    label: string;
    topics: MapTopic[];
};

function TopicTable({ label, topics }: Props) {
    const { t } = useTranslation();

    return (
        <div className="overflow-hidden rounded-xl border bg-card">
            <Table aria-label={label}>
                <TableHeader>
                    <TableRow>
                        <TableHead>{t("topics.name")}</TableHead>
                        <TableHead className="w-28 @xl:w-60">{t("parent.howWell")}</TableHead>
                        <TableHead className="hidden w-34 @xl:table-cell">
                            {t("students.lastLesson")}
                        </TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {topics.map(({ id, title, index, date }) => (
                        <TableRow key={id}>
                            <TableCell className="h-18 wrap-anywhere">
                                <p className="font-medium text-foreground">{title}</p>
                                <p className="mt-1 text-xs text-muted-foreground @xl:hidden">
                                    {formatDay(date)}
                                </p>
                            </TableCell>
                            <TableCell>
                                <IndexBar value={index} />
                            </TableCell>
                            <TableCell className="hidden @xl:table-cell">
                                {formatDay(date)}
                            </TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </div>
    );
}

export default TopicTable;
