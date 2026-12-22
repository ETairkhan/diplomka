import { useTranslation } from "react-i18next";

function Logo() {
    const { t } = useTranslation();

    return (
        <div className="flex items-center gap-2.5">
            <svg viewBox="0 0 32 32" aria-hidden="true" className="size-8 text-primary">
                <rect width="32" height="32" rx="8" fill="currentColor" />
                <g fill="white">
                    <rect x="8" y="11.5" width="4" height="9" rx="2" />
                    <rect x="14" y="7" width="4" height="18" rx="2" />
                    <rect x="20" y="10" width="4" height="12" rx="2" />
                </g>
            </svg>
            <p className="text-primary">
                <span className="font-bold">{t("app.brand")}</span> {t("app.edu")}
            </p>
        </div>
    );
}

export default Logo;
