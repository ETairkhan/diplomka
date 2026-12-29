import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Users } from "lucide-react";
import { getStudents } from "@/api/students";
import Breadcrumbs from "@/components/Breadcrumbs";
import EmptyState from "@/components/EmptyState";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import NextSteps from "./NextSteps";
import UploadForm from "./UploadForm";
import useUploadLesson from "./useUploadLesson";

function Upload() {
    const { t } = useTranslation();
    const [params] = useSearchParams();
    const students = useQuery({ queryKey: ["students"], queryFn: getStudents });
    const upload = useUploadLesson();

    if (!students.data) {
        return <LoadState failed={students.isError} onRetry={() => students.refetch()} />;
    }

    const requested = students.data.find(
        ({ id, consent_status }) =>
            id === params.get("student") && consent_status.processing === "given"
    );

    return (
        <>
            <Breadcrumbs
                to="/teacher/lessons"
                parent={t("menu.lessons")}
                current={t("upload.new")}
            />
            <PageHeader title={t("upload.title")} subtitle={t("upload.subtitle")} />
            {students.data.length === 0 ? (
                <EmptyState icon={Users} title="students.empty" text="students.emptyForTeacher" />
            ) : (
                <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_368px]">
                    <UploadForm students={students.data} requested={requested} upload={upload} />
                    <NextSteps isUploading={upload.isPending} />
                </div>
            )}
        </>
    );
}

export default Upload;
