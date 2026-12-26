import { useTranslation } from "react-i18next";
import { FileText } from "lucide-react";
import type { Material } from "@/api/materials";
import type { Topic } from "@/api/topics";
import { TableCell, TableRow } from "@/components/ui/table";
import { formatDay, isToday } from "@/lib/dates";
import { fileType, formatSize } from "@/lib/files";
import FileStatus from "./FileStatus";

type Props = {
    file: Material;
    topics: Topic[];
};

function FileRow({ file, topics }: Props) {
    const { t } = useTranslation();
    const type = fileType(file.file_name);
    const size = formatSize(file.size_bytes);
    const uploaded = isToday(file.created_at) ? t("subjects.today") : formatDay(file.created_at);
    const status = <FileStatus status={file.status} topics={topics} />;

    return (
        <TableRow>
            <TableCell>
                <div className="flex items-center gap-3">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                        <FileText className="size-4" />
                    </span>
                    <div className="min-w-0">
                        <p className="font-medium wrap-anywhere text-foreground">
                            {file.file_name}
                        </p>
                        <div className="xl:hidden">
                            <p className="mt-0.5 mb-1.5 text-xs text-muted-foreground">
                                {[type, size, uploaded].join(" · ")}
                            </p>
                            {status}
                        </div>
                    </div>
                </div>
            </TableCell>
            <TableCell className="hidden xl:table-cell">{type}</TableCell>
            <TableCell className="hidden xl:table-cell">{size}</TableCell>
            <TableCell className="hidden xl:table-cell">{uploaded}</TableCell>
            <TableCell className="hidden xl:table-cell">{status}</TableCell>
        </TableRow>
    );
}

export default FileRow;
