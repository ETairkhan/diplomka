import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { BookOpen, Plus } from "lucide-react";
import { getSubjects } from "@/api/subjects";
import { useUser } from "@/auth/auth-context";
import EmptyState from "@/components/EmptyState";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { homeFor } from "@/lib/roles";
import Materials from "./Materials";
import SubjectForm from "./SubjectForm";
import SubjectLink from "./SubjectLink";

function Subjects() {
    const user = useUser();
    const { subjectId } = useParams();
    const navigate = useNavigate();
    const { t } = useTranslation();
    const [adding, setAdding] = useState(false);
    const subjects = useQuery({ queryKey: ["subjects"], queryFn: getSubjects });

    if (!subjects.data) {
        return <LoadState failed={subjects.isError} onRetry={() => subjects.refetch()} />;
    }

    const isAdmin = user.role === "org_admin";
    const page = homeFor(user.role) + "/subjects/";
    const opened = subjects.data.find((s) => s.id === subjectId) ?? subjects.data[0];

    return (
        <Dialog open={adding} onOpenChange={setAdding}>
            <PageHeader title={t("menu.subjects")} subtitle={t("subjects.subtitle")}>
                {isAdmin && (
                    <DialogTrigger asChild>
                        <Button variant="outline" className="h-10 gap-2 px-4">
                            <Plus />
                            {t("subjects.new")}
                        </Button>
                    </DialogTrigger>
                )}
            </PageHeader>
            {opened ? (
                <div className="grid items-start gap-6 lg:grid-cols-[270px_minmax(0,1fr)]">
                    <section className="rounded-xl border bg-card">
                        <h2 className="border-b px-4 py-4 font-semibold md:px-6">
                            {t("subjects.list")}
                        </h2>
                        <ul className="flex flex-col gap-2 p-2">
                            {subjects.data.map((subject) => (
                                <li key={subject.id}>
                                    <SubjectLink
                                        subject={subject}
                                        path={page + subject.id}
                                        isOpen={subject.id === opened.id}
                                    />
                                </li>
                            ))}
                        </ul>
                    </section>
                    <Materials subject={opened} topicsPath={page + opened.id + "/topics"} />
                </div>
            ) : (
                <EmptyState
                    icon={BookOpen}
                    title="subjects.empty"
                    text={isAdmin ? "subjects.emptyText" : "subjects.emptyForTeacher"}
                />
            )}
            <DialogContent>
                <SubjectForm
                    onCreated={(subject) => {
                        setAdding(false);
                        navigate(page + subject.id);
                    }}
                />
            </DialogContent>
        </Dialog>
    );
}

export default Subjects;
