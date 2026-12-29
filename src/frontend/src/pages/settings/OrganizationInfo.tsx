import { useTranslation } from "react-i18next";
import Field from "@/components/Field";
import LoadState from "@/components/LoadState";
import LockedInput from "@/components/LockedInput";
import Section from "@/components/Section";
import useOrganization from "@/lib/useOrganization";
import { organizationTypes } from "./schemas";

function OrganizationInfo() {
    const { t } = useTranslation();
    const { data, isError, refetch } = useOrganization();

    return (
        <Section title={t("settings.organization")}>
            {data ? (
                <div className="flex flex-col gap-5 p-6">
                    <Field id="organization_name" label="settings.name">
                        <LockedInput id="organization_name" value={data.name} />
                    </Field>
                    <Field id="organization_type" label="settings.type">
                        <LockedInput
                            id="organization_type"
                            value={t(organizationTypes[data.type])}
                        />
                    </Field>
                    <Field id="pause" label="settings.pause" hint="settings.adminOnly">
                        <LockedInput
                            id="pause"
                            value={t("settings.pauseValue", { count: data.student_pause_seconds })}
                            aria-describedby="pause-note"
                        />
                    </Field>
                </div>
            ) : (
                <LoadState failed={isError} onRetry={() => refetch()} />
            )}
        </Section>
    );
}

export default OrganizationInfo;
