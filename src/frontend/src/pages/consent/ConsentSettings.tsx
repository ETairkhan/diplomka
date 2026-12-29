import { useTranslation } from "react-i18next";
import PageHeader from "@/components/PageHeader";
import ConsentCard from "./ConsentCard";

function ConsentSettings() {
    const { t } = useTranslation();

    return (
        <>
            <PageHeader title={t("menu.settingsConsent")} subtitle={t("consent.subtitle")} />
            <div className="max-w-[662px]">
                <ConsentCard />
            </div>
        </>
    );
}

export default ConsentSettings;
