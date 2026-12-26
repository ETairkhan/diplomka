import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Users } from "lucide-react";
import { getStudents } from "@/api/students";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import StudentTable from "./StudentTable";

function Students() {
    const { t } = useTranslation();
    const students = useQuery({ queryKey: ["students"], queryFn: getStudents });

    if (!students.data) {
        return <LoadState failed={students.isError} onRetry={() => students.refetch()} />;
    }

    if (students.data.length === 0) {
        return (
            <>
                <PageHeader title={t("menu.students")} />
                <section className="flex min-h-80 flex-col items-center justify-center rounded-xl border bg-card p-6 text-center">
                    <span className="flex size-16 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                        <Users className="size-8" />
                    </span>
                    <h2 className="mt-3 font-semibold">{t("students.empty")}</h2>
                    <p className="mt-1.5 text-sm text-muted-foreground">
                        {t("students.emptyForTeacher")}
                    </p>
                </section>
            </>
        );
    }

    const subjects = students.data.flatMap((s) => s.subjects.map((subject) => subject.name));
    const count = t("students.count", { count: students.data.length });

    return (
        <>
            <PageHeader
                title={t("menu.students")}
                subtitle={[count, [...new Set(subjects)].join(", ")].filter(Boolean).join(" · ")}
            />
            <StudentTable students={students.data} />
        </>
    );
}

export default Students;
