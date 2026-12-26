import { useTranslation } from "react-i18next";
import { Lock } from "lucide-react";
import type { Subject } from "@/api/subjects";
import LoadState from "@/components/LoadState";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import FileRow from "./FileRow";
import useMaterials from "./useMaterials";

type Props = {
    subject: Subject;
};

function Materials({ subject }: Props) {
    const { t } = useTranslation();
    const { data, isError, refetch } = useMaterials(subject.id);

    return (
        <section className="overflow-hidden rounded-xl border bg-card">
            <h2 className="border-b px-4 py-4 font-semibold wrap-anywhere md:px-6">
                {t("subjects.materialsOf", { name: subject.name })}
            </h2>
            {!data && <LoadState failed={isError} onRetry={() => refetch()} />}
            {data?.files.length === 0 && (
                <p className="p-6 text-sm text-muted-foreground">{t("subjects.noFiles")}</p>
            )}
            {data && data.files.length > 0 && (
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
                        {data.files.map((file) => (
                            <FileRow
                                key={file.id}
                                file={file}
                                topics={data.topics.filter(
                                    (topic) => topic.source_material_id === file.id
                                )}
                            />
                        ))}
                    </TableBody>
                </Table>
            )}
            <p className="m-4 flex gap-3 rounded-lg bg-background p-4 text-[13px] leading-5 text-slate-600 md:m-6">
                <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                {t("subjects.privacy")}
            </p>
        </section>
    );
}

export default Materials;
