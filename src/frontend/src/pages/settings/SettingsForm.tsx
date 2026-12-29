import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { updateOrganization } from "@/api/organization";
import type { Organization } from "@/api/organization";
import { useMe, useUser } from "@/auth/auth-context";
import Field from "@/components/Field";
import FormError from "@/components/FormError";
import LockedInput from "@/components/LockedInput";
import Notice from "@/components/Notice";
import PageHeader from "@/components/PageHeader";
import RadioTabs from "@/components/RadioTabs";
import Section from "@/components/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import useNotice from "@/lib/useNotice";
import ConsentCard from "@/pages/consent/ConsentCard";
import OrganizationFields from "./OrganizationFields";
import OrganizationInfo from "./OrganizationInfo";
import { reportLanguages, settingsSchema } from "./schemas";
import type { SettingsValues } from "./schemas";

type Props = {
    organization?: Organization;
};

function SettingsForm({ organization }: Props) {
    const user = useUser();
    const { updateProfile } = useMe();
    const { t } = useTranslation();
    const { notice, showNotice, hideNotice } = useNotice();
    const queryClient = useQueryClient();
    const saving = useMutation({
        // By default a request made offline waits silently and is sent later, even from a closed page.
        networkMode: "always",
        mutationFn: ({ organization, ...profile }: SettingsValues) =>
            Promise.all([updateProfile(profile), organization && saveOrganization(organization)]),
        onSuccess: (_, values) => {
            reset(values, { keepValues: true, keepDirtyValues: false });
            showNotice("settings.saved");
        },
    });
    const {
        register,
        handleSubmit,
        reset,
        formState: { errors },
    } = useForm<SettingsValues>({
        resolver: zodResolver(settingsSchema),
        values: {
            full_name: user.full_name,
            report_language: user.report_language,
            organization,
        },
        // Settings changed on another device must reach the untouched fields, or saving returns the old ones.
        resetOptions: { keepDirtyValues: true },
    });

    async function saveOrganization(values: Organization) {
        await updateOrganization(values);
        await queryClient.invalidateQueries({ queryKey: ["organization"] });
    }

    return (
        <>
            <PageHeader
                title={t("menu.settings")}
                subtitle={t(
                    user.role === "student" ? "settings.studentSubtitle" : "settings.subtitle"
                )}
            >
                <Button
                    type="submit"
                    form="settings"
                    className="h-10 px-4"
                    disabled={saving.isPending}
                >
                    {t("common.save")}
                </Button>
            </PageHeader>
            {saving.isError && (
                <div className="mb-6">
                    <FormError error="errors.server" />
                </div>
            )}
            <div className="grid items-start gap-6 xl:grid-cols-2">
                {/* The consents have their own buttons and windows, so they stay outside the form. */}
                <form
                    id="settings"
                    onSubmit={handleSubmit((values) => saving.mutate(values))}
                    onChange={hideNotice}
                    noValidate
                    className="contents"
                >
                    <Section title={t("settings.profile")}>
                        <div className="flex flex-col gap-5 p-6">
                            <Field
                                id="full_name"
                                label="team.fullName"
                                error={errors.full_name?.message}
                            >
                                <Input
                                    id="full_name"
                                    autoComplete="name"
                                    aria-invalid={!!errors.full_name}
                                    aria-describedby="full_name-note"
                                    {...register("full_name")}
                                />
                            </Field>
                            <Field id="email" label="login.email">
                                <LockedInput id="email" value={user.email} />
                            </Field>
                            <RadioTabs
                                label="invite.lang"
                                hint="settings.languageHint"
                                options={reportLanguages}
                                className="h-12 sm:h-11"
                                {...register("report_language")}
                            />
                        </div>
                    </Section>
                    {organization && (
                        <OrganizationFields register={register} errors={errors.organization} />
                    )}
                </form>
                {user.role === "teacher" && <OrganizationInfo />}
                {user.role === "student" && <ConsentCard />}
            </div>
            <Notice text={notice} />
        </>
    );
}

export default SettingsForm;
