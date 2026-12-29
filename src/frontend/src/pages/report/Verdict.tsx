import { useTranslation } from "react-i18next";
import { Check, Pencil } from "lucide-react";
import type { LessonAnalysis } from "@/api/lessons";
import statusColors from "./statusColors";

type Props = {
    topic: LessonAnalysis["topics"][number];
};

function Verdict({ topic }: Props) {
    const { t } = useTranslation();
    const { status, model_status, confirmed_at } = topic;

    if (!confirmed_at) {
        return null;
    }
    if (status === model_status) {
        return (
            <p className="flex items-center gap-1.5 text-[13px] font-medium text-status-green-text">
                <Check className="size-4 shrink-0" />
                {t("report.confirmed")}
            </p>
        );
    }
    return (
        <p className="flex items-center gap-1.5 text-[13px] font-medium text-primary">
            <Pencil className="size-3.5 shrink-0" />
            {t("report.changed", {
                status: t("status." + statusColors[model_status]).toLowerCase(),
            })}
        </p>
    );
}

export default Verdict;
