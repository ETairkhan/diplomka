import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import type { LessonAnalysis } from "@/api/lessons";
import StatusBadge from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import EvidenceRow from "./EvidenceRow";
import statusColors from "./statusColors";
import Verdict from "./Verdict";

const texts = {
    red: "text-status-red-text",
    yellow: "text-status-yellow-text",
    green: "text-status-green-text",
    gray: "text-muted-foreground",
};

type Props = {
    topic: LessonAnalysis["topics"][number];
};

function TopicCard({ topic }: Props) {
    const { t } = useTranslation();
    const { title, status, index, reason, evidence, repeated_explanations, confirmed_at } = topic;
    // Topics checked before this visit start folded, so the ones that are left are easy to find.
    const [isOpen, setIsOpen] = useState(!confirmed_at);
    const color = statusColors[status];

    return (
        <li className="rounded-xl border bg-card px-4 py-4 text-sm text-slate-700 md:px-6">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <h3 className="min-w-0 flex-[1_1_12rem] text-[15px] font-semibold wrap-anywhere text-foreground">
                    {title}
                </h3>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    {!isOpen && <Verdict topic={topic} />}
                    <StatusBadge status={color} />
                    {index !== null && (
                        <span className={"font-semibold whitespace-nowrap " + texts[color]}>
                            {t("common.percent", { value: Math.floor(index) })}
                        </span>
                    )}
                    {confirmed_at && (
                        <Button
                            variant="ghost"
                            aria-label={t("report.details", { title })}
                            aria-expanded={isOpen}
                            onClick={() => setIsOpen(!isOpen)}
                            className="-my-2 -mr-2 size-10 text-muted-foreground"
                        >
                            <ChevronDown className={isOpen ? "rotate-180" : ""} />
                        </Button>
                    )}
                </div>
            </div>
            {isOpen && (
                <>
                    {reason && <p className="mt-2 leading-5 wrap-anywhere">{reason}</p>}
                    <ul className="mt-2 divide-y divide-muted">
                        {evidence.map((item) => (
                            <EvidenceRow
                                key={item.segment + item.kind + item.quote}
                                evidence={item}
                            />
                        ))}
                    </ul>
                    <div className="mt-2 flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-3">
                        <p className="text-xs text-muted-foreground">
                            {repeated_explanations > 0
                                ? t("report.repeated", { value: repeated_explanations })
                                : t("report.notRepeated")}
                        </p>
                        <Verdict topic={topic} />
                    </div>
                </>
            )}
        </li>
    );
}

export default TopicCard;
