import { useTranslation } from "react-i18next";
import { useUser } from "@/auth/auth-context";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import useOrganization from "@/lib/useOrganization";
import SettingsForm from "./SettingsForm";

function Settings() {
    const { role } = useUser();
    const { t } = useTranslation();
    const { data, isError, refetch } = useOrganization();

    if (role !== "org_admin") {
        return <SettingsForm />;
    }

    if (data) {
        return <SettingsForm organization={data} />;
    }

    return (
        <>
            <PageHeader title={t("menu.settings")} subtitle={t("settings.subtitle")} />
            <section className="rounded-xl border bg-card">
                <LoadState failed={isError} onRetry={() => refetch()} />
            </section>
        </>
    );
}

export default Settings;
