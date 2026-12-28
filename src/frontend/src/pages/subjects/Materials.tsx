import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Lock } from "lucide-react";
import { ApiError } from "@/api/client";
import type { Subject } from "@/api/subjects";
import LoadState from "@/components/LoadState";
import Dropzone from "./Dropzone";
import FileTable from "./FileTable";
import useMaterials from "./useMaterials";
import useUpload from "./useUpload";

type Props = {
    subject: Subject;
    topicsPath: string;
};

function Materials({ subject, topicsPath }: Props) {
    const { t } = useTranslation();
    const { data, isError, refetch } = useMaterials(subject.id);
    const { mutate, variables, isPending, error, progress } = useUpload();
    const upload = variables?.subjectId === subject.id ? variables : undefined;
    const uploading = isPending ? variables.file.name : undefined;
    const isUnreadable = error instanceof ApiError && error.status === 415;
    const reason = isUnreadable ? "subjects.unreadable" : "errors.server";
    const uploadError = error && upload ? reason : "";
    const isInTable = data?.files.some((file) => file.id === upload?.replacedId);
    const hasRows = data && (data.files.length > 0 || (uploading && upload));

    return (
        <section className="@container overflow-hidden rounded-xl border bg-card">
            <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 border-b px-4 md:px-6">
                <h2 className="py-2 font-semibold wrap-anywhere">
                    {t("subjects.materialsOf", { name: subject.name })}
                </h2>
                <Link
                    to={topicsPath}
                    className="flex h-10 items-center text-[13px] font-medium text-primary hover:underline"
                >
                    {t("topics.link")}
                </Link>
            </div>
            <div className="p-4 md:p-6">
                <Dropzone
                    key={subject.id}
                    uploading={uploading}
                    error={isInTable ? "" : uploadError}
                    onUpload={(material) => mutate({ ...material, subjectId: subject.id })}
                />
            </div>
            {!data && <LoadState failed={isError} onRetry={() => refetch()} />}
            {data && !hasRows && (
                <p className="px-4 text-sm text-muted-foreground md:px-6">
                    {t("subjects.noFiles")}
                </p>
            )}
            {hasRows && (
                <FileTable
                    {...data}
                    upload={upload}
                    uploading={uploading}
                    progress={progress}
                    error={uploadError}
                    onReplace={(replacedId, material) =>
                        mutate({ ...material, subjectId: subject.id, replacedId })
                    }
                />
            )}
            <p className="m-4 flex gap-3 rounded-lg bg-background p-4 text-[13px] leading-5 text-slate-600 md:m-6">
                <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                {t("subjects.privacy")}
            </p>
        </section>
    );
}

export default Materials;
