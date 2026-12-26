import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { LucideIcon } from "lucide-react";

type Props = {
    number: number;
    icon: LucideIcon;
    title: string;
    text: string;
    locked?: boolean;
    children: ReactNode;
};

function Step({ number, icon: Icon, title, text, locked, children }: Props) {
    const { t } = useTranslation();

    return (
        <li className="flex flex-col rounded-xl border bg-card p-6">
            <div className="flex items-center justify-between">
                <span
                    className={
                        "flex size-10 items-center justify-center rounded-full " +
                        (locked ? "bg-secondary text-muted-foreground" : "bg-accent text-primary")
                    }
                >
                    <Icon className="size-5" />
                </span>
                <span className="text-[13px] text-muted-foreground">
                    {t("students.step", { number })}
                </span>
            </div>
            <h2 className={"mt-5 font-semibold " + (locked ? "text-muted-foreground" : "")}>
                {t(title)}
            </h2>
            <p className="mt-2 mb-4 flex-1 text-sm leading-[1.5] text-slate-600">{t(text)}</p>
            {children}
        </li>
    );
}

export default Step;
