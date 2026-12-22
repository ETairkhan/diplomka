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
import { loginSchema } from "./schemas";
import type { LoginForm } from "./schemas";

function errorKey(error: unknown): string {
    if (error instanceof ApiError && error.status === 401) {
        return "login.invalid";
    }
    if (error instanceof ApiError && error.status === 429) {
        return "login.locked";
    }
    return "errors.server";
}

function Login() {
    const { user, login } = useMe();
    const { t } = useTranslation();
    const [error, setError] = useState("");
    const {
        register,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = useForm<LoginForm>({
        resolver: zodResolver(loginSchema),
    });

    if (user) {
        return <Navigate to={homeFor(user.role)} replace />;
    }

    async function onSubmit(data: LoginForm) {
        setError("");
        try {
            await login(data.email, data.password);
        } catch (e) {
            setError(errorKey(e));
        }
    }

    return (
        <AuthLayout>
            <h1 className="text-[26px] leading-tight font-bold sm:text-[28px]">
                {t("login.title")}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">{t("login.subtitle")}</p>

            <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-8 flex flex-col gap-5">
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
                <Field id="password" label="login.password" error={errors.password?.message}>
                    <PasswordInput
                        id="password"
                        autoComplete="current-password"
                        aria-invalid={!!errors.password}
                        aria-describedby="password-note"
                        {...register("password")}
                    />
                </Field>
                <FormError error={error} />
                <Button
                    type="submit"
                    className="mt-2 h-12 w-full text-[15px] sm:h-11"
                    disabled={isSubmitting}
                >
                    {t("login.submit")}
                </Button>
            </form>

            <div className="mt-7 flex flex-col items-center gap-1 text-sm sm:mt-8 sm:flex-row sm:border-t sm:pt-4">
                <p className="text-muted-foreground">{t("login.noAccount")}</p>
                <Link to="/register" className="font-medium text-primary hover:underline">
                    {t("login.register")}
                </Link>
            </div>
            <p className="mt-auto pt-6 text-center text-xs text-muted-foreground sm:mt-0 sm:pt-1.5 sm:text-left sm:text-[13px]">
                {t("login.inviteNote")}
            </p>
        </AuthLayout>
    );
}

export default Login;
