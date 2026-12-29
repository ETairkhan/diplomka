import type { Ref } from "react";
import { useTranslation } from "react-i18next";
import type { Student } from "@/api/students";
import Avatar from "@/components/Avatar";
import Badge from "@/components/Badge";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectItemText,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { isAdult } from "@/lib/dates";

type Props = {
    ref: Ref<HTMLButtonElement>;
    students: Student[];
    chosen?: Student;
    isInvalid: boolean;
    disabled: boolean;
    onChoose: (id: string) => void;
};

function StudentSelect({ ref, students, chosen, isInvalid, disabled, onChoose }: Props) {
    const { t } = useTranslation();

    return (
        <Select value={chosen?.id ?? ""} disabled={disabled} onValueChange={onChoose}>
            <SelectTrigger
                ref={ref}
                id="student_id"
                aria-invalid={isInvalid}
                aria-describedby="student_id-note"
            >
                <SelectValue placeholder={t("team.chooseStudent")}>
                    {chosen && (
                        <span className="flex items-center gap-2">
                            <Avatar name={chosen.full_name} small />
                            <span className="line-clamp-1">{chosen.full_name}</span>
                        </span>
                    )}
                </SelectValue>
            </SelectTrigger>
            <SelectContent>
                {students.map(({ id, full_name, birth_date, subjects, consent_status }) => {
                    const isBlocked = consent_status.processing !== "given";
                    const reason = isAdult(birth_date)
                        ? "upload.blockedByStudent"
                        : "upload.blockedByParent";

                    return (
                        <SelectItem key={id} value={id} textValue={full_name} disabled={isBlocked}>
                            <Avatar name={full_name} small />
                            <SelectItemText>
                                <span
                                    className={
                                        "block font-medium wrap-anywhere " +
                                        (isBlocked ? "text-muted-foreground" : "")
                                    }
                                >
                                    {full_name}
                                </span>{" "}
                                <span
                                    className={
                                        "block text-xs " +
                                        (isBlocked ? "text-status-yellow-text" : "text-slate-600")
                                    }
                                >
                                    {isBlocked
                                        ? t(reason)
                                        : subjects.map(({ name }) => name).join(", ")}
                                </span>
                            </SelectItemText>
                            {isBlocked && (
                                <span className="ml-auto hidden sm:block">
                                    <Badge color="yellow">{t("students.consent_missing")}</Badge>
                                </span>
                            )}
                        </SelectItem>
                    );
                })}
            </SelectContent>
        </Select>
    );
}

export default StudentSelect;
