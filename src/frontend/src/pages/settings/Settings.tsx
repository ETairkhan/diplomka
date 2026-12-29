import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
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
import { profileSchema } from "./schemas";
import type { Profile } from "./schemas";

const languages = { ru: "invite.ru", en: "invite.en" };

function Settings() {
    const user = useUser();
    const { updateProfile } = useMe();
    const { t } = useTranslation();
    const { notice, showNotice } = useNotice();
    const saving = useMutation({
        // By default a request made offline waits silently and is sent later, even from a closed page.
        networkMode: "always",
        mutationFn: updateProfile,
        onSuccess: () => showNotice("settings.saved"),
    });
    const {
        register,
        handleSubmit,
        formState: { errors },
    } = useForm<Profile>({
        resolver: zodResolver(profileSchema),
        defaultValues: { full_name: user.full_name, report_language: user.report_language },
    });

    return (
        <>
            <PageHeader title={t("menu.settings")} subtitle={t("settings.subtitle")}>
                <Button
                    type="submit"
                    form="settings"
                    className="h-10 px-4"
                    disabled={saving.isPending}
                >
                    {t("common.save")}
                </Button>
            </PageHeader>
            {/* The consents have their own buttons and windows, so they stay outside the form. */}
            <div className="grid items-start gap-6 xl:grid-cols-2">
                <form
                    id="settings"
                    onSubmit={handleSubmit((profile) => saving.mutate(profile))}
                    noValidate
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
                                options={languages}
                                className="h-12 sm:h-11"
                                {...register("report_language")}
                            />
                            <FormError error={saving.isError ? "errors.server" : ""} />
                        </div>
                    </Section>
                </form>
                {user.role === "student" && <ConsentCard />}
            </div>
            <Notice text={notice} />
        </>
    );
}

export default Settings;
