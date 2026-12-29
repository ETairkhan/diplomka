import { useOutletContext } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FileText } from "lucide-react";
import type { Student } from "@/api/students";
import EmptyState from "@/components/EmptyState";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import Section from "@/components/Section";
import SectionLink from "@/components/SectionLink";
import { firstName } from "@/lib/names";
import useProgress from "@/pages/student/useProgress";
import LastLesson from "./LastLesson";
import ReportList from "./ReportList";
import TopicsCard from "./TopicsCard";

const MAX_LESSONS = 4;

function ParentHome() {
    const { t } = useTranslation();
    const child = useOutletContext<Student>();
    const { subjects, lessons, reports, topics, failed, retry } = useProgress(child.id);

    if (!subjects || !lessons) {
        return <LoadState failed={failed} onRetry={retry} />;
    }

    const names = subjects.map(({ name }) => name).join(", ");
    const teachers = [...new Set(subjects.flatMap(({ teacher_name }) => teacher_name ?? []))];
    const last = reports?.find(({ summary }) => summary);

    return (
        <>
            <PageHeader
                title={[firstName(child.full_name), names].filter(Boolean).join(" · ")}
                subtitle={
                    teachers.length > 0
                        ? t("parent.teacher", {
                              count: teachers.length,
                              names: teachers.join(", "),
                          })
                        : undefined
                }
            />
            {lessons.length === 0 ? (
                <EmptyState icon={FileText} title="lessons.empty" text="myLessons.emptyText" />
            ) : (
                <>
                    {!reports && <LoadState failed={failed} onRetry={retry} />}
                    <div className="grid gap-4 @4xl:grid-cols-[minmax(0,10fr)_minmax(0,7fr)] @4xl:gap-6">
                        {last && <LastLesson report={last} isLatest={last.id === lessons[0].id} />}
                        {topics.length > 0 && <TopicsCard topics={topics} childId={child.id} />}
                    </div>
                    {/* On a phone the reports have their own tab, but without them the page is empty. */}
                    <div className={"mt-6 " + (reports && !last ? "" : "hidden md:block")}>
                        <Section
                            title={t("menu.reports")}
                            action={
                                lessons.length > MAX_LESSONS && (
                                    <SectionLink to={"/parent/reports?child=" + child.id}>
                                        {t("parent.allReports")}
                                    </SectionLink>
                                )
                            }
                        >
                            <ReportList
                                lessons={lessons.slice(0, MAX_LESSONS)}
                                reports={reports ?? []}
                                subjects={subjects}
                            />
                        </Section>
                    </div>
                </>
            )}
        </>
    );
}

export default ParentHome;
