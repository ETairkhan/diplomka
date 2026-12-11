import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

function Login() {
    const { t } = useTranslation();
    return (
        <main className="min-h-screen bg-background p-8">
            <h1 className="text-2xl font-semibold">{t("login.title")}</h1>
            <Button className="mt-4">{t("login.submit")}</Button>
        </main>
    );
}

export default Login;
