import type { FieldErrors, UseFormRegister } from "react-hook-form";
import { useTranslation } from "react-i18next";
import Field from "@/components/Field";
import RadioTabs from "@/components/RadioTabs";
import Section from "@/components/Section";
import { Input } from "@/components/ui/input";
import { organizationTypes } from "./schemas";
import type { SettingsValues } from "./schemas";

type Props = {
    register: UseFormRegister<SettingsValues>;
    errors?: FieldErrors<SettingsValues>["organization"];
};

function OrganizationFields({ register, errors }: Props) {
    const { t } = useTranslation();

    return (
        <div className="space-y-6">
            <Section title={t("settings.organization")}>
                <div className="flex flex-col gap-5 p-6">
                    <Field
                        id="organization_name"
                        label="settings.name"
                        error={errors?.name?.message}
                    >
                        <Input
                            id="organization_name"
                            autoComplete="organization"
                            aria-invalid={!!errors?.name}
                            aria-describedby="organization_name-note"
                            {...register("organization.name")}
                        />
                    </Field>
                    <RadioTabs
                        label="settings.type"
                        hint="settings.typeHint"
                        options={organizationTypes}
                        className="h-24 sm:h-22"
                        {...register("organization.type")}
                    />
                </div>
            </Section>
            <Section title={t("settings.analysis")}>
                <div className="p-6">
                    <Field
                        id="pause"
                        label="settings.pause"
                        hint="settings.pauseHint"
                        error={errors?.student_pause_seconds?.message}
                    >
                        <div className="flex items-center gap-3">
                            <Input
                                id="pause"
                                type="number"
                                className="w-40"
                                aria-invalid={!!errors?.student_pause_seconds}
                                aria-describedby="pause-unit pause-note"
                                {...register("organization.student_pause_seconds", {
                                    valueAsNumber: true,
                                })}
                            />
                            <span id="pause-unit" className="text-sm text-slate-600">
                                {t("settings.seconds")}
                            </span>
                        </div>
                    </Field>
                </div>
            </Section>
        </div>
    );
}

export default OrganizationFields;
