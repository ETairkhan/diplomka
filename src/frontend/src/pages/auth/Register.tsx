import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, Navigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api/client";
import { useMe } from "@/auth/auth-context";
import Field from "@/components/Field";
import FormError from "@/components/FormError";
import PasswordInput from "@/components/PasswordInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import AuthLayout from "@/layout/AuthLayout";
import { homeFor } from "@/lib/roles";
import { registerSchema } from "./schemas";
import type { RegisterForm } from "./schemas";

function Register() {
    const { user, registerOrg } = useMe();
    const { t } = useTranslation();
    const [error, setError] = useState("");
    const {
        register,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = useForm<RegisterForm>({
        resolver: zodResolver(registerSchema),
    });

    if (user) {
        return <Navigate to={homeFor(user.role)} replace />;
    }

    async function onSubmit(data: RegisterForm) {
        setError("");
        try {
            await registerOrg(data);
        } catch (e) {
            if (e instanceof ApiError && e.status === 409) {
                setError("register.emailTaken");
            } else {
                setError("errors.server");
            }
        }
    }

    return (
        <AuthLayout>
            <h1 className="text-[26px] leading-tight font-bold sm:text-[28px]">
                {t("register.title")}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">{t("register.subtitle")}</p>

            <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-8 flex flex-col gap-5">
                <Field
                    id="organization_name"
                    label="register.orgName"
                    error={errors.organization_name?.message}
                >
                    <Input
                        id="organization_name"
                        autoComplete="organization"
                        aria-invalid={!!errors.organization_name}
                        aria-describedby="organization_name-note"
                        {...register("organization_name")}
                    />
                </Field>
                <Field id="full_name" label="register.name" error={errors.full_name?.message}>
                    <Input
                        id="full_name"
                        autoComplete="name"
                        aria-invalid={!!errors.full_name}
                        aria-describedby="full_name-note"
                        {...register("full_name")}
                    />
                </Field>
                <Field id="email" label="login.email" error={errors.email?.message}>
                    <Input
                        id="email"
                        type="email"
                        autoComplete="email"
                        aria-invalid={!!errors.email}
                        aria-describedby="email-note"
                        {...register("email")}
                    />
                </Field>
                <Field
                    id="password"
                    label="login.password"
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
                <FormError error={error} />
                <Button
                    type="submit"
                    className="h-12 w-full text-[15px] sm:h-11"
                    disabled={isSubmitting}
                >
                    {t("register.submit")}
                </Button>
            </form>

            <p className="mt-3.5 flex justify-center gap-1 text-sm text-muted-foreground sm:justify-start">
                {t("register.haveAccount")}
                <Link to="/login" className="font-medium text-primary hover:underline">
                    {t("login.submit")}
                </Link>
            </p>
        </AuthLayout>
    );
}

export default Register;
