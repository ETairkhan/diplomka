import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { Student } from "@/api/students";
import { NativeSelect } from "@/components/ui/native-select";

type Props = {
    subjects: Student["subjects"];
    selected: string;
};

function SubjectSelect({ subjects, selected }: Props) {
    const { t } = useTranslation();
    const [params, setParams] = useSearchParams();

    return (
        <NativeSelect
            aria-label={t("students.subject")}
            value={selected}
            onChange={(e) =>
                setParams(
                    { ...Object.fromEntries(params), subject: e.target.value },
                    { replace: true }
                )
            }
            className="w-full rounded-lg bg-card sm:w-55"
        >
            {subjects.map(({ id, name }) => (
                <option key={id} value={id}>
                    {name}
                </option>
            ))}
        </NativeSelect>
    );
}

export default SubjectSelect;
