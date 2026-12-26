import { useState } from "react";
import { useIsMutating, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { UserPlus, Users } from "lucide-react";
import { getStudents } from "@/api/students";
import { useUser } from "@/auth/auth-context";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import FirstSteps from "./FirstSteps";
import StudentForm from "./StudentForm";
import StudentReady from "./StudentReady";
import StudentTable from "./StudentTable";
import type { StudentInvite } from "./useCreateStudent";

function Students() {
    const user = useUser();
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const [invites, setInvites] = useState<StudentInvite[]>([]);
    const saving = useIsMutating() > 0;
    const students = useQuery({ queryKey: ["students"], queryFn: getStudents });

    if (!students.data) {
        return <LoadState failed={students.isError} onRetry={() => students.refetch()} />;
    }

    const isAdmin = user.role === "org_admin";
    const isEmpty = students.data.length === 0;
    const names = students.data.flatMap((s) => s.subjects.map((subject) => subject.name));
    const subjects = [...new Set(names)].join(", ");
    const count = t("students.count", { count: students.data.length });

    function changeOpen(value: boolean) {
        // If saving fails, only the open form knows which student to continue with.
        if (saving) {
            return;
        }
        setOpen(value);
        if (value) {
            setInvites([]);
        }
    }

    function showLinks(created: StudentInvite[]) {
        setInvites(created);
        setOpen(true);
    }

    return (
        <Dialog open={open} onOpenChange={changeOpen}>
            {isAdmin && isEmpty ? (
                <>
                    <PageHeader
                        title={t("students.welcome", { name: user.full_name.split(" ")[0] })}
                        subtitle={t("students.welcomeText")}
                    />
                    <FirstSteps />
                </>
            ) : (
                <PageHeader
                    title={t("menu.students")}
                    subtitle={subjects ? `${count} · ${subjects}` : count}
                >
                    {isAdmin && (
                        <DialogTrigger asChild>
                            <Button variant="outline" className="h-10 gap-2 px-4">
                                <UserPlus />
                                {t("students.add")}
                            </Button>
                        </DialogTrigger>
                    )}
                </PageHeader>
            )}
            {isEmpty ? (
                <section className="flex min-h-80 flex-col items-center justify-center rounded-xl border bg-card p-6 text-center">
                    <span className="flex size-16 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                        <Users className="size-8" />
                    </span>
                    <h2 className="mt-3 font-semibold">{t("students.empty")}</h2>
                    <p className="mt-1.5 text-sm text-muted-foreground">
                        {t(isAdmin ? "students.emptyText" : "students.emptyForTeacher")}
                    </p>
                </section>
            ) : (
                <StudentTable students={students.data} />
            )}
            <DialogContent>
                {invites.length > 0 ? (
                    <StudentReady invites={invites} />
                ) : (
                    <StudentForm onCreated={showLinks} />
                )}
            </DialogContent>
        </Dialog>
    );
}

export default Students;
