import { useState } from "react";
import type { SubmitEvent } from "react";
import { Navigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api/client";
import { useMe } from "@/auth/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { homeFor } from "@/lib/roles";
import { loginSchema } from "./schemas";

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
    const [pending, setPending] = useState(false);

    if (user) {
        return <Navigate to={homeFor(user.role)} replace />;
    }

    async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
        event.preventDefault();
        setError("");

        const fields = Object.fromEntries(new FormData(event.currentTarget));
        const form = loginSchema.safeParse(fields);
        if (!form.success) {
            setError(form.error.issues[0].message);
            return;
        }

        setPending(true);
        try {
            await login(form.data.email, form.data.password);
        } catch (e) {
            setError(errorKey(e));
        } finally {
            setPending(false);
        }
    }

    return (
        <main className="mx-auto mt-24 max-w-sm p-4">
            <h1 className="mb-3 text-2xl font-semibold">{t("login.title")}</h1>
            <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
                <Label htmlFor="email">{t("login.email")}</Label>
                <Input id="email" name="email" type="email" autoComplete="email" />
                <Label htmlFor="password">{t("login.password")}</Label>
                <Input
                    id="password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                />
                {error && (
                    <p role="alert" className="text-sm text-status-red-text">
                        {t(error)}
                    </p>
                )}
                <Button type="submit" disabled={pending}>
                    {t("login.submit")}
                </Button>
            </form>
        </main>
    );
}

export default Login;
