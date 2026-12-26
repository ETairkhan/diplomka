import { useTranslation } from "react-i18next";
import type { ConsentText } from "@/api/consents";
import type { Student } from "@/api/students";
import { useUser } from "@/auth/auth-context";
import Badge from "@/components/Badge";
import Person from "@/components/Person";
import { isAdult } from "@/lib/dates";
import ConsentDetails from "./ConsentDetails";

type Props = {
    student: Student;
    text: ConsentText;
};

function StudentConsent({ student, text }: Props) {
    const user = useUser();
    const { t } = useTranslation();
    const adult = isAdult(student.birth_date);
    const status = student.consent_status.processing;

    return (
        <div role="group" aria-label={student.full_name} className="flex flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <Person
                    name={student.full_name}
                    note={student.subjects.map((subject) => subject.name).join(", ")}
                />
                <Badge color={status === "given" ? "green" : "yellow"}>
                    {t("consent." + status)}
                </Badge>
            </div>
            {adult === (user.role === "student") ? (
                <ConsentDetails student={student} text={text} />
            ) : (
                <p className="text-sm text-muted-foreground">
                    {t(adult ? "consent.adult" : "consent.minor")}
                </p>
            )}
        </div>
    );
}

export default StudentConsent;
