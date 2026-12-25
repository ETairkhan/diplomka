import { Link, Navigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useUser } from "@/auth/auth-context";
import LoadState from "@/components/LoadState";
import CardLayout from "@/layout/CardLayout";
import { isAdult } from "@/lib/dates";
import { homeFor } from "@/lib/roles";
import ConsentForm from "./ConsentForm";
import useConsentData from "./useConsentData";

function Consent() {
    const { studentId } = useParams();
    const user = useUser();
    const { t } = useTranslation();
    const { students, text, failed, retry } = useConsentData();
    const home = homeFor(user.role);

    if (!students || !text) {
        return (
            <CardLayout wide>
                <LoadState failed={failed} onRetry={retry} />
                {failed && (
                    <Link to={home} className="px-6 text-sm text-primary hover:underline">
                        {t("consent.toCabinet")}
                    </Link>
                )}
            </CardLayout>
        );
    }

    // A parent signs for children under 18, an adult student signs for themselves.
    const unsigned = students.filter(
        (s) =>
            s.consent_status.processing !== "given" &&
            isAdult(s.birth_date) === (user.role === "student")
    );
    const student = studentId ? unsigned.find((s) => s.id === studentId) : unsigned[0];
    const back = studentId ? home + "/settings" : home;

    if (!student) {
        return <Navigate to={back} replace />;
    }

    return (
        <CardLayout wide>
            <ConsentForm key={student.id} student={student} text={text} back={back} />
        </CardLayout>
    );
}

export default Consent;
