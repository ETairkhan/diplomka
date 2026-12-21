import { AudioLines } from "lucide-react";
import { useTranslation } from "react-i18next";

function Logo() {
    const { t } = useTranslation();

    return (
        <div className="flex items-center gap-2">
            <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <AudioLines className="size-5" />
            </div>
            <p className="text-lg text-primary">
                <span className="font-bold">{t("app.brand")}</span> {t("app.edu")}
            </p>
        </div>
    );
}

export default Logo;
