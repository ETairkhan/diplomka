import { useTranslation } from "react-i18next";
import { RefreshCw } from "lucide-react";

type Props = {
    reason: string;
    about: string[];
};

function PendingCard({ reason, about }: Props) {
    const { t } = useTranslation();

    return (
        <li className="flex flex-col rounded-xl border p-6 text-sm text-slate-600">
            <p className="text-xs text-muted-foreground">{about.join(" · ")}</p>
            <h3 className="mt-1 text-base font-semibold">{t("myLessons.title_" + reason)}</h3>
            <p className="mt-2">{t("myLessons.text_" + reason)}</p>
            {reason === "processing" && (
                <p className="mt-auto flex items-center gap-2 pt-4 text-[13px]">
                    <RefreshCw aria-hidden className="size-4 shrink-0" />
                    {t("myLessons.howLong")}
                </p>
            )}
        </li>
    );
}

export default PendingCard;
