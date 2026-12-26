import { useTranslation } from "react-i18next";
import type { LucideIcon } from "lucide-react";

type Props = {
    icon: LucideIcon;
    title: string;
    text: string;
};

function EmptyState({ icon: Icon, title, text }: Props) {
    const { t } = useTranslation();

    return (
        <section className="flex min-h-80 flex-col items-center justify-center rounded-xl border bg-card p-6 text-center">
            <span className="flex size-16 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                <Icon className="size-8" />
            </span>
            <h2 className="mt-3 font-semibold">{t(title)}</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">{t(text)}</p>
        </section>
    );
}

export default EmptyState;
