import { useTranslation } from "react-i18next";
import { useUser } from "@/auth/auth-context";
import LoadState from "@/components/LoadState";
import Section from "@/components/Section";
import { isAdult } from "@/lib/dates";
import StudentConsent from "./StudentConsent";
import useConsentData from "./useConsentData";

function ConsentCard() {
    const { role } = useUser();
    const { t } = useTranslation();
    const { students, text, failed, retry } = useConsentData();
    const canSign = students ? students.some((s) => isAdult(s.birth_date)) : failed;

    // Under 18 a parent gives the consent, so a student has nothing to do here.
    if (role === "student" && !canSign) {
        return null;
    }

    return (
        <Section title={t("consent.title")}>
            {students && text ? (
                <div className="divide-y">
                    {students.map((student) => (
                        <StudentConsent key={student.id} student={student} text={text} />
                    ))}
                </div>
            ) : (
                <LoadState failed={failed} onRetry={retry} />
            )}
        </Section>
    );
}

export default ConsentCard;
