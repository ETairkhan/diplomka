import { useTranslation } from "react-i18next";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";

type Props = {
    index: number;
    previous?: number;
};

function IndexChange({ index, previous }: Props) {
    const { t } = useTranslation();

    if (previous === undefined) {
        return (
            <span className="inline-flex h-6 items-center rounded-full bg-accent px-2.5 font-medium text-primary">
                {t("topics.new")}
            </span>
        );
    }
    if (index === previous) {
        return (
            <span className="flex items-center gap-1.5 text-muted-foreground">
                <Minus className="size-4" />
                {t("studentCard.same")}
            </span>
        );
    }

    const isBetter = index > previous;
    const Icon = isBetter ? ArrowUpRight : ArrowDownRight;

    return (
        <span
            className={
                "flex items-center gap-1.5 " +
                (isBetter ? "text-status-green-text" : "text-status-red-text")
            }
        >
            <Icon className="size-4" />
            {t(isBetter ? "studentCard.better" : "studentCard.worse")}
        </span>
    );
}

export default IndexChange;
