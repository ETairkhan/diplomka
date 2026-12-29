import { useOutletContext } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FileText } from "lucide-react";
import type { Student } from "@/api/students";
import EmptyState from "@/components/EmptyState";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import { firstName } from "@/lib/names";
import useProgress from "@/pages/student/useProgress";
import ReportList from "./ReportList";

function ParentReports() {
    const { t } = useTranslation();
    const child = useOutletContext<Student>();
    const { subjects, lessons, reports, failed, retry } = useProgress(child.id);
    const title = t("menu.reports") + " · " + firstName(child.full_name);

    if (!subjects || !lessons) {
        return <LoadState failed={failed} onRetry={retry} />;
    }

    return (
        <>
            <PageHeader title={title} subtitle={t("parent.reportsSubtitle")} />
            {lessons.length === 0 ? (
                <EmptyState icon={FileText} title="lessons.empty" text="myLessons.emptyText" />
            ) : (
                <>
                    {!reports && <LoadState failed={failed} onRetry={retry} />}
                    <div className="rounded-xl border bg-card">
                        <ReportList
                            label={title}
                            lessons={lessons}
                            reports={reports ?? []}
                            subjects={subjects}
                        />
                    </div>
                </>
            )}
        </>
    );
}

export default ParentReports;
