import { useTranslation } from "react-i18next";
import { Check, CircleQuestionMark, FileText, MessageCircleOff, X } from "lucide-react";
import { cn } from "cn";
import type { AssessedTopic } from "@/api/lessons";
import { usePlayer } from "./player-context";
import TimeCode from "./TimeCode";

const icons = {
    correct: { Icon: Check, color: "text-status-green" },
    mistake: { Icon: X, color: "text-status-red" },
    repeat_request: { Icon: CircleQuestionMark, color: "text-status-yellow" },
    no_answer: { Icon: MessageCircleOff, color: "text-status-red" },
};

type Props = {
    evidence: AssessedTopic["evidence"][number];
};

function EvidenceRow({ evidence }: Props) {
    const { t } = useTranslation();
    const { moment } = usePlayer();
    const { kind, quote, comment, start_ms, material } = evidence;
    const { Icon, color } = icons[kind];
    // The server names a place in English: "slide 6".
    const [type, number] = material?.place.split(" ") ?? [];

    return (
        <li
            className={cn(
                "flex flex-wrap items-start gap-x-4 gap-y-2 py-2.5 leading-5",
                moment?.ms === start_ms && "-mx-2 rounded-lg bg-accent/60 px-2"
            )}
        >
            <div className="flex min-w-0 flex-[1_1_16rem] gap-2.5">
                <Icon className={"mt-0.5 size-4 shrink-0 " + color} />
                <div className="min-w-0 wrap-anywhere">
                    <span className="sr-only">{t("report.kind_" + kind)}</span>
                    <p>{t("report.quote", { quote })}</p>
                    <p className="mt-0.5 text-[13px] text-muted-foreground">{comment}</p>
                </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pl-6.5 text-xs text-muted-foreground">
                <TimeCode ms={start_ms} text={t("report.quote", { quote })} />
                {material && (
                    <p className="flex max-w-60 items-start gap-1.5 wrap-anywhere">
                        <FileText className="mt-0.5 size-3.5 shrink-0" />
                        <span>
                            {material.file},{" "}
                            {t("report.place_" + type, { number, defaultValue: material.place })}
                        </span>
                    </p>
                )}
            </div>
        </li>
    );
}

export default EvidenceRow;
