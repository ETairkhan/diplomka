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
};

function Materials({ subject }: Props) {
    const { t } = useTranslation();
    const { data, isError, refetch } = useMaterials(subject.id);
    const { mutate, variables, isPending, error, progress } = useUpload();
    const isOwnUpload = variables?.subjectId === subject.id;
    const uploading = isPending && isOwnUpload ? variables.file : undefined;
    const isUnreadable = error instanceof ApiError && error.status === 415;
    const uploadError = isUnreadable ? "subjects.unreadable" : "errors.server";

    return (
        <section className="overflow-hidden rounded-xl border bg-card">
            <h2 className="border-b px-4 py-4 font-semibold wrap-anywhere md:px-6">
                {t("subjects.materialsOf", { name: subject.name })}
            </h2>
            <Dropzone
                key={subject.id}
                uploading={isPending ? variables.file.name : undefined}
                error={error && isOwnUpload ? uploadError : ""}
                onUpload={(material) => mutate({ ...material, subjectId: subject.id })}
            />
            {!data && <LoadState failed={isError} onRetry={() => refetch()} />}
            {data?.files.length === 0 && !uploading && (
                <p className="px-4 text-sm text-muted-foreground md:px-6">
                    {t("subjects.noFiles")}
                </p>
            )}
            {data && (data.files.length > 0 || uploading) && (
                <FileTable {...data} uploading={uploading} progress={progress} />
            )}
            <p className="m-4 flex gap-3 rounded-lg bg-background p-4 text-[13px] leading-5 text-slate-600 md:m-6">
                <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                {t("subjects.privacy")}
            </p>
        </section>
    );
}

export default Materials;
