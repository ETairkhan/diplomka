import { useTranslation } from "react-i18next";
import type { Material } from "@/api/materials";
import type { Topic } from "@/api/topics";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDay, isToday } from "@/lib/dates";
import FileRow from "./FileRow";
import FileStatus from "./FileStatus";
import UploadProgress from "./UploadProgress";

type Props = {
    files: Material[];
    topics: Topic[];
    uploading?: File;
    progress?: number;
};

function FileTable({ files, topics, uploading, progress }: Props) {
    const { t } = useTranslation();

    return (
        <Table>
            <TableHeader className="bg-transparent">
                <TableRow>
                    <TableHead>{t("subjects.file")}</TableHead>
                    <TableHead className="hidden w-18 xl:table-cell">
                        {t("subjects.type")}
                    </TableHead>
                    <TableHead className="hidden w-22 xl:table-cell">
                        {t("subjects.size")}
                    </TableHead>
                    <TableHead className="hidden w-27 xl:table-cell">
                        {t("subjects.uploaded")}
                    </TableHead>
                    <TableHead className="hidden w-56 xl:table-cell">
                        {t("subjects.topicsState")}
                    </TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {uploading && (
                    <FileRow
                        name={uploading.name}
                        size={uploading.size}
                        uploaded={t("subjects.now")}
                        status={
                            <span className="text-[13px] font-medium text-primary">
                                {t("subjects.uploading")}
                            </span>
                        }
                    >
                        <UploadProgress value={progress} />
                    </FileRow>
                )}
                {files.map((file) => (
                    <FileRow
                        key={file.id}
                        name={file.file_name}
                        size={file.size_bytes}
                        uploaded={
                            isToday(file.created_at)
                                ? t("subjects.today")
                                : formatDay(file.created_at)
                        }
                        status={
                            <FileStatus
                                status={file.status}
                                topics={topics.filter(
                                    (topic) => topic.source_material_id === file.id
                                )}
                            />
                        }
                    />
                ))}
            </TableBody>
        </Table>
    );
}

export default FileTable;
