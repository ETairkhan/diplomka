import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMe } from "@/auth/auth-context";
import { Button } from "@/components/ui/button";

type Props = {
    title: string;
};

function Home({ title }: Props) {
    const { user, logout } = useMe();
    const { t } = useTranslation();
    const [error, setError] = useState("");

    async function onLogout() {
        setError("");
        try {
            await logout();
        } catch {
            setError("errors.server");
        }
    }

    return (
        <main className="p-8">
            <h1 className="text-2x1 font-semibold">{t(title)}</h1>
            <p className="text-muted-foreground">{user?.full_name}</p>
            <Button variant="outline" className="mt-4" onClick={onLogout}>
                {t("common.logout")}
            </Button>
            {error && (
                <p role="alert" className="mt-4 text-sm text-status-red-text">
                    {t(error)}
                </p>
            )}
        </main>
    );
}

export default Home;
