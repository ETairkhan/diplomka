import { Link, Navigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Upload } from "lucide-react";
import { getStudents } from "@/api/students";
import Badge from "@/components/Badge";
import Breadcrumbs from "@/components/Breadcrumbs";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { isAdult } from "@/lib/dates";
import StudentProgress from "./StudentProgress";

function StudentCard() {
    const { t } = useTranslation();
    const { studentId } = useParams();
    const students = useQuery({ queryKey: ["students"], queryFn: getStudents });

    if (!students.data) {
        return <LoadState failed={students.isError} onRetry={() => students.refetch()} />;
    }

    const student = students.data.find(({ id }) => id === studentId);
    if (!student) {
        return <Navigate to="/teacher/students" replace />;
    }

    const { full_name, birth_date, subjects } = student;
    const consent = student.consent_status.processing;
    const languages = new Set(subjects.map(({ teaching_language }) => teaching_language));

    return (
        <>
            <Breadcrumbs to="/teacher/students" parent={t("menu.students")} current={full_name} />
            <PageHeader
                title={full_name}
                badge={
                    <Badge color={consent === "given" ? "green" : "yellow"}>
                        {t("studentCard.consent_" + consent)}
                    </Badge>
                }
                subtitle={
                    subjects.length > 0
                        ? t("studentCard.learns", {
                              subjects: subjects.map(({ name }) => name).join(", "),
                              languages: [...languages]
                                  .map((language) => t("lessons.language_" + language))
                                  .join(", ")
                                  .toLowerCase(),
                          })
                        : undefined
                }
            >
                {consent === "given" ? (
                    <Button asChild className="h-10 gap-2 px-4">
                        <Link to={"/teacher/upload?student=" + student.id}>
                            <Upload />
                            {t("menu.upload")}
                        </Link>
                    </Button>
                ) : (
                    <p className="text-xs text-muted-foreground">
                        {t(
                            isAdult(birth_date)
                                ? "upload.blockedByStudent"
                                : "upload.blockedByParent"
                        )}
                    </p>
                )}
            </PageHeader>
            {/* The key keeps the results of one student from showing in the card of another. */}
            <StudentProgress key={student.id} student={student} />
        </>
    );
}

export default StudentCard;
