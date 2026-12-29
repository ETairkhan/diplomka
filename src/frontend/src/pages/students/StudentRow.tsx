import { useTranslation } from "react-i18next";
import type { Student } from "@/api/students";
import { useUser } from "@/auth/auth-context";
import Badge from "@/components/Badge";
import IndexBar from "@/components/IndexBar";
import Person from "@/components/Person";
import { TableCell, TableRow } from "@/components/ui/table";
import { formatDay } from "@/lib/dates";

type Props = {
    student: Student;
};

function StudentRow({ student }: Props) {
    const { t } = useTranslation();
    const { role } = useUser();
    const { average_index, red_topics, last_lesson_date } = student;
    const consent = student.consent_status.processing;
    const languages = [...new Set(student.subjects.map((subject) => subject.teaching_language))];
    const index = typeof average_index === "number" && <IndexBar value={average_index} />;
    const lastLesson = last_lesson_date && formatDay(last_lesson_date);

    return (
        <TableRow>
            <TableCell>
                <Person
                    name={student.full_name}
                    to={role === "teacher" ? "/teacher/students/" + student.id : undefined}
                    note={student.subjects.map((subject) => subject.name).join(", ")}
                >
                    <div className="text-xs lg:hidden">
                        <p className="uppercase">{languages.join(", ")}</p>
                        {lastLesson && (
                            <>
                                <p>{t("students.redCount", { topics: red_topics ?? "—" })}</p>
                                <p>{t("students.lessonOn", { date: lastLesson })}</p>
                            </>
                        )}
                    </div>
                </Person>
            </TableCell>
            <TableCell className="hidden lg:table-cell">
                <div className="flex gap-1">
                    {languages.map((language) => (
                        <span
                            key={language}
                            className={
                                "inline-flex h-6 w-8 items-center justify-center rounded-md text-xs font-medium uppercase " +
                                (language === "en"
                                    ? "bg-accent text-primary"
                                    : "bg-secondary text-slate-600")
                            }
                        >
                            {language}
                        </span>
                    ))}
                </div>
            </TableCell>
            <TableCell className="hidden lg:table-cell">{index || "—"}</TableCell>
            <TableCell
                className={
                    "hidden lg:table-cell " + (red_topics ? "font-medium text-status-red-text" : "")
                }
            >
                {red_topics ?? "—"}
            </TableCell>
            <TableCell className="hidden lg:table-cell">{lastLesson || "—"}</TableCell>
            <TableCell>
                {index && <div className="mb-1.5 lg:hidden">{index}</div>}
                <Badge color={consent === "given" ? "green" : "yellow"}>
                    {t("students.consent_" + consent)}
                </Badge>
            </TableCell>
        </TableRow>
    );
}

export default StudentRow;
