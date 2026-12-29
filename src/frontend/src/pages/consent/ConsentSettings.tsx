import { useTranslation } from "react-i18next";
import PageHeader from "@/components/PageHeader";
import ReportLanguage from "@/pages/settings/ReportLanguage";
import ConsentCard from "./ConsentCard";

function ConsentSettings() {
    const { t } = useTranslation();

    return (
        <>
            <PageHeader title={t("menu.settingsConsent")} subtitle={t("consent.subtitle")} />
            <div className="grid items-start gap-6 xl:grid-cols-[7fr_10fr]">
                <ReportLanguage />
                <ConsentCard />
            </div>
        </>
    );
}

export default ConsentSettings;
