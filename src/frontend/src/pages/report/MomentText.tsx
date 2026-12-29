import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Transcript } from "@/api/lessons";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { formatTime } from "@/lib/files";
import type { Moment } from "./player-context";

const NEIGHBOURS = 2;

type Props = {
    moment: Moment;
    transcript: Transcript;
    children: ReactNode;
};

function MomentText({ moment, transcript, children }: Props) {
    const { t } = useTranslation();
    const { segments, speakers } = transcript;
    const roles = new Map(speakers.map(({ label, role }) => [label, role]));
    const next = segments.findIndex(({ start_ms }) => start_ms > moment.ms);
    const current = (next === -1 ? segments.length : next) - 1;

    return (
        <Dialog>
            <DialogTrigger asChild>{children}</DialogTrigger>
            <DialogContent className="sm:max-w-[520px]">
                <DialogHeader>
                    <DialogTitle>{t("report.fragment")}</DialogTitle>
                    <DialogDescription className="wrap-anywhere">
                        {formatTime(moment.ms)} · {moment.text}
                    </DialogDescription>
                </DialogHeader>
                <ul className="space-y-1 text-sm leading-5">
                    {segments.map(({ speaker, start_ms, text }, i) =>
                        Math.abs(i - current) > NEIGHBOURS ? null : (
                            <li
                                key={start_ms + speaker}
                                aria-current={i === current}
                                className="rounded-lg px-3 py-2 wrap-anywhere aria-[current=true]:bg-accent"
                            >
                                <p className="text-xs text-slate-600">
                                    {t("report.speaker_" + roles.get(speaker))}{" "}
                                    {formatTime(start_ms)}
                                </p>
                                <p className="mt-0.5">{text}</p>
                            </li>
                        )
                    )}
                </ul>
            </DialogContent>
        </Dialog>
    );
}

export default MomentText;
