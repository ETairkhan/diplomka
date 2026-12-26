import { useTranslation } from "react-i18next";
import type { Student } from "@/api/students";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import StudentRow from "./StudentRow";

type Props = {
    students: Student[];
};

function StudentTable({ students }: Props) {
    const { t } = useTranslation();

    return (
        <>
            <section className="overflow-hidden rounded-xl border bg-card">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>{t("roles.student")}</TableHead>
                            <TableHead className="hidden w-[10%] lg:table-cell xl:w-[12%]">
                                {t("students.language")}
                            </TableHead>
                            <TableHead className="hidden w-[14%] lg:table-cell xl:w-[18%]">
                                {t("students.index")}
                            </TableHead>
                            <TableHead className="hidden w-[12%] lg:table-cell">
                                {t("students.redTopics")}
                            </TableHead>
                            <TableHead className="hidden w-[13%] lg:table-cell">
                                {t("students.lastLesson")}
                            </TableHead>
                            <TableHead className="w-36 xl:w-[17%]">
                                <span className="lg:hidden">{t("students.indexAndConsent")}</span>
                                <span className="hidden lg:inline">{t("students.consent")}</span>
                            </TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {students.map((student) => (
                            <StudentRow key={student.id} student={student} />
                        ))}
                    </TableBody>
                </Table>
            </section>
            <p className="mt-4 text-xs text-muted-foreground">{t("students.legend")}</p>
        </>
    );
}

export default StudentTable;
