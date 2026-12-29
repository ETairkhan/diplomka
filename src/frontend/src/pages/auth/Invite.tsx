import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { Link, Navigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Lock, Users } from "lucide-react";
import { ApiError, getInvite } from "@/api/client";
import { useMe } from "@/auth/auth-context";
import Field from "@/components/Field";
import FormError from "@/components/FormError";
import PasswordInput from "@/components/PasswordInput";
import RadioTabs from "@/components/RadioTabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import CardLayout from "@/layout/CardLayout";
import { inviteSchema } from "./schemas";
import type { InviteForm } from "./schemas";

const languages = { ru: "invite.ru", en: "invite.en" };

function errorKey(error: unknown): string {
    if (error instanceof ApiError && error.status === 409) {
        return "register.emailTaken";
    }
    if (error instanceof ApiError && error.status === 410) {
        return "invite.invalid";
    }
    return "errors.server";
}

function Invite() {
    const { token = "" } = useParams();
    const { user, acceptInvite } = useMe();
    const { t } = useTranslation();
    const [error, setError] = useState("");
    const invite = useQuery({
        queryKey: ["invite", token],
        queryFn: () => getInvite(token),
        retry: false,
    });
    const {
        register,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = useForm<InviteForm>({
        resolver: zodResolver(inviteSchema),
        defaultValues: { report_language: "ru" },
    });

    // The consent page opens the cabinet by itself when there is nothing to sign.
    if (user) {
        return <Navigate to="/consent" replace />;
    }

    if (invite.isPending) {
        return (
            <CardLayout>
                <p className="text-muted-foreground">{t("common.loading")}</p>
            </CardLayout>
        );
    }

    if (invite.isError) {
        const invalid = invite.error instanceof ApiError && invite.error.status < 500;
        return (
            <CardLayout>
                <div role="alert">
                    <h1 className="text-lg leading-snug font-semibold">
                        {t(invalid ? "invite.invalid" : "errors.server")}
                    </h1>
                </div>
                <Link to="/login" className="mt-4 inline-block text-primary hover:underline">
                    {t("login.submit")}
                </Link>
            </CardLayout>
        );
    }

    const data = invite.data;

    async function onSubmit(form: InviteForm) {
        setError("");
        try {
            await acceptInvite(token, form);
        } catch (e) {
            setError(errorKey(e));
        }
    }

    return (
        <CardLayout>
            <div className="flex size-12 items-center justify-center rounded-full bg-status-green-bg text-status-green">
                <Users className="size-5" />
            </div>
            <h1 className="mt-3.5 text-[22px] leading-tight font-bold">{t("invite.title")}</h1>
            <p className="mt-2 text-sm leading-[1.5] text-muted-foreground">
                {t("invite.text_" + data.role, {
                    inviter: data.inviter_name,
                    org: data.org_name,
                    student: data.student_name,
                })}
            </p>

            <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 flex flex-col gap-5">
                <Field id="email" label="login.email">
                    <div className="relative">
                        <Input
                            id="email"
                            value={data.email}
                            readOnly
                            autoComplete="username"
                            className="bg-background pr-11 text-muted-foreground"
                        />
                        <Lock className="absolute inset-y-0 right-3.5 my-auto size-4 text-muted-foreground" />
                    </div>
                </Field>
                <Field
                    id="password"
                    label="invite.password"
                    hint="register.passwordHint"
                    error={errors.password?.message}
                >
                    <PasswordInput
                        id="password"
                        autoComplete="new-password"
                        aria-invalid={!!errors.password}
                        aria-describedby="password-note"
                        {...register("password")}
                    />
                </Field>
                <RadioTabs
                    label="invite.lang"
                    options={languages}
                    {...register("report_language")}
                />
                <FormError error={error} />
                <Button
                    type="submit"
                    className="mt-2 h-12 w-full text-[15px] sm:h-11"
                    disabled={isSubmitting}
                >
                    {t("invite.submit")}
                </Button>
            </form>
        </CardLayout>
    );
}

export default Invite;
