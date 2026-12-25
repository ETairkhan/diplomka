import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { getStudents } from "@/api/students";
import Field from "@/components/Field";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import { NativeSelect } from "@/components/ui/native-select";

function Upload() {
    const { t } = useTranslation();
    const students = useQuery({ queryKey: ["students"], queryFn: getStudents });

    if (!students.data) {
        return <LoadState failed={students.isError} onRetry={() => students.refetch()} />;
    }

    const blocked = students.data.filter((s) => s.consent_status.processing !== "given");

    return (
        <>
            <PageHeader title={t("menu.upload")} />
            <section className="max-w-[662px] rounded-xl border bg-card p-6">
                <Field
                    id="student"
                    label="roles.student"
                    hint={blocked.length > 0 ? "upload.blocked" : undefined}
                >
                    <NativeSelect id="student" aria-describedby="student-note" defaultValue="">
                        <option value="">{t("team.chooseStudent")}</option>
                        {students.data.map((student) =>
                            blocked.includes(student) ? (
                                <option key={student.id} disabled>
                                    {t("upload.noConsent", { name: student.full_name })}
                                </option>
                            ) : (
                                <option key={student.id} value={student.id}>
                                    {student.full_name}
                                </option>
                            )
                        )}
                    </NativeSelect>
                </Field>
                <p className="mt-6 rounded-lg border border-dashed p-10 text-center text-muted-foreground">
                    {t("common.soon")}
                </p>
            </section>
        </>
    );
}

export default Upload;
