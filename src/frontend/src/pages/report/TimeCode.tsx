import { useTranslation } from "react-i18next";
import { FileText, Play } from "lucide-react";
import { cn } from "cn";
import { formatTime } from "@/lib/files";
import MomentText from "./MomentText";
import { usePlayer } from "./player-context";
import type { Moment } from "./player-context";

const chip =
    "inline-flex h-6 items-center gap-1.5 rounded-md bg-accent px-2 text-xs font-medium whitespace-nowrap text-primary";
const button = chip + " cursor-pointer hover:bg-blue-100";

function TimeCode({ ms, text }: Moment) {
    const { t } = useTranslation();
    const { moment, play, transcript } = usePlayer();
    const time = formatTime(ms);
    const isCurrent = moment?.ms === ms;

    if (play) {
        return (
            <button
                type="button"
                aria-label={t("report.listenFrom", { time })}
                aria-current={isCurrent}
                onClick={() => play({ ms, text })}
                className={cn(button, isCurrent && "bg-primary text-white hover:bg-primary")}
            >
                <Play className="size-3" />
                {time}
            </button>
        );
    }
    if (transcript) {
        return (
            <MomentText moment={{ ms, text }} transcript={transcript}>
                <button
                    type="button"
                    aria-label={t("report.readFrom", { time })}
                    className={button}
                >
                    <FileText className="size-3" />
                    {time}
                </button>
            </MomentText>
        );
    }
    return <span className={chip}>{time}</span>;
}

export default TimeCode;
