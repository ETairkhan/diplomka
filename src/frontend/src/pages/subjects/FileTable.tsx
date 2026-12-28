import { useTranslation } from "react-i18next";
import type { Material } from "@/api/materials";
import type { Topic } from "@/api/topics";
import FormError from "@/components/FormError";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDay, isToday } from "@/lib/dates";
import FileRow from "./FileRow";
import FileStatus from "./FileStatus";
import ReplaceFile from "./ReplaceFile";
import UploadProgress from "./UploadProgress";
import type { NewMaterial } from "./schemas";
import type { Upload } from "./useUpload";

type Props = {
    files: Material[];
    topics: Topic[];
    upload?: Upload;
    uploading?: string;
    progress?: number;
    error: string;
    onReplace: (fileId: string, material: NewMaterial) => void;
};

function FileTable({ files, topics, upload, uploading, progress, error, onReplace }: Props) {
    const { t } = useTranslation();
    const uploadStatus = (
        <span className="text-[13px] font-medium text-primary">{t("subjects.uploading")}</span>
    );

    return (
        <Table>
            <TableHeader className="bg-transparent">
                <TableRow>
                    <TableHead>{t("subjects.file")}</TableHead>
                    <TableHead className="hidden w-18 @3xl:table-cell">
                        {t("subjects.type")}
                    </TableHead>
                    <TableHead className="hidden w-22 @3xl:table-cell">
                        {t("subjects.size")}
                    </TableHead>
                    <TableHead className="hidden w-27 @3xl:table-cell">
                        {t("subjects.uploaded")}
                    </TableHead>
                    <TableHead className="hidden w-53 @3xl:table-cell">
                        {t("subjects.topicsState")}
                    </TableHead>
                    <TableHead className="w-14">
                        <span className="sr-only">{t("subjects.replace")}</span>
                    </TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {uploading && upload && !upload.replacedId && (
                    <FileRow
                        name={upload.file.name}
                        size={upload.file.size}
                        uploaded={t("subjects.now")}
                        status={uploadStatus}
                    >
                        <UploadProgress value={progress} />
                    </FileRow>
                )}
                {files.map((file) => {
                    const isReplaced = upload?.replacedId === file.id;
                    return (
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
                                isReplaced && uploading ? (
                                    uploadStatus
                                ) : (
                                    <FileStatus
                                        status={file.status}
                                        topics={topics.filter(
                                            (topic) => topic.source_material_id === file.id
                                        )}
                                    />
                                )
                            }
                            action={
                                <ReplaceFile
                                    name={file.file_name}
                                    uploading={uploading}
                                    onReplace={(material) => onReplace(file.id, material)}
                                />
                            }
                        >
                            {isReplaced && uploading && <UploadProgress value={progress} />}
                            {isReplaced && error && (
                                <div className="mt-1.5 mb-1">
                                    <FormError error={error} />
                                </div>
                            )}
                        </FileRow>
                    );
                })}
            </TableBody>
        </Table>
    );
}

export default FileTable;
