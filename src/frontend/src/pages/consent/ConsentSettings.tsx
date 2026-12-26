import { useTranslation } from "react-i18next";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import StudentConsent from "./StudentConsent";
import useConsentData from "./useConsentData";

type Props = {
    title: string;
};

function ConsentSettings({ title }: Props) {
    const { t } = useTranslation();
    const { students, text, failed, retry } = useConsentData();

    return (
        <>
            <PageHeader title={t(title)} subtitle={t("consent.subtitle")} />
            <section className="max-w-[662px] rounded-xl border bg-card">
                <h2 className="border-b px-6 py-4 font-semibold">{t("consent.title")}</h2>
                {students && text ? (
                    <div className="divide-y">
                        {students.map((student) => (
                            <StudentConsent key={student.id} student={student} text={text} />
                        ))}
                    </div>
                ) : (
                    <LoadState failed={failed} onRetry={retry} />
                )}
            </section>
        </>
    );
}

export default ConsentSettings;
