import { useTranslation } from "react-i18next";
import Badge from "@/components/Badge";
import IndexBar from "@/components/IndexBar";
import { TableCell, TableRow } from "@/components/ui/table";
import { formatDay } from "@/lib/dates";
import { getStatus } from "@/lib/status";
import IndexChange from "./IndexChange";
import type { MapTopic } from "./topicMap";

type Props = {
    topic: MapTopic;
};

function MapRow({ topic }: Props) {
    const { t } = useTranslation();
    const { title, index, previous, date } = topic;
    const status = getStatus(index);
    const badge = <Badge color={status}>{t("studentCard.status_" + status)}</Badge>;
    const change = <IndexChange index={index} previous={previous} />;

    return (
        <TableRow>
            <TableCell className="wrap-anywhere">
                <p className="font-medium text-foreground">{title}</p>
                <div className="mt-2 space-y-2 text-xs @4xl:hidden">
                    {badge}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        {change}
                        <span>{formatDay(date)}</span>
                    </div>
                </div>
            </TableCell>
            <TableCell className="hidden @4xl:table-cell">{badge}</TableCell>
            <TableCell className="pr-4 @4xl:pr-2">
                <IndexBar value={index} />
            </TableCell>
            <TableCell className="hidden text-xs @4xl:table-cell">{change}</TableCell>
            <TableCell className="hidden @4xl:table-cell">{formatDay(date)}</TableCell>
        </TableRow>
    );
}

export default MapRow;
