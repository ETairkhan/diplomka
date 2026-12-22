import { Check, Pencil } from "lucide-react";
import { useTranslation } from "react-i18next";
import StatusBadge from "@/components/StatusBadge";
import type { Status } from "@/lib/status";

const topics: { label: string; status: Status }[] = [
    { label: "promo.topic1", status: "red" },
    { label: "promo.topic2", status: "yellow" },
    { label: "promo.topic3", status: "green" },
];

function AuthPromo() {
    const { t } = useTranslation();

    return (
        <aside
            aria-hidden="true"
            className="hidden w-1/2 flex-col items-center justify-center bg-accent p-10 lg:flex"
        >
            <div className="w-full max-w-[480px] rounded-xl border bg-card p-7">
                <p className="text-base font-semibold">{t("promo.reportTitle")}</p>
                <p className="mt-1 text-[13px] text-muted-foreground">{t("promo.reportStudent")}</p>
                <div className="mt-5">
                    {topics.map((topic) => (
                        <div
                            key={topic.label}
                            className="flex items-center justify-between border-t py-3.5 text-sm"
                        >
                            {t(topic.label)}
                            <StatusBadge status={topic.status} />
                        </div>
                    ))}
                </div>
                <div className="mt-2 flex gap-2">
                    <span className="flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-[13px] font-medium text-primary-foreground">
                        <Check className="size-4" />
                        {t("promo.confirm")}
                    </span>
                    <span className="flex h-9 items-center gap-2 rounded-lg border bg-card px-4 text-[13px] font-medium">
                        <Pencil className="size-4" />
                        {t("promo.edit")}
                    </span>
                </div>
            </div>
            <p className="mt-6 max-w-[290px] text-center text-[22px] leading-[30px] font-bold">
                {t("promo.title")}
            </p>
            <p className="mt-2 text-center text-sm text-muted-foreground">{t("promo.text")}</p>
        </aside>
    );
}

export default AuthPromo;
