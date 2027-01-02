import { useState } from "react";
import type { ReactNode } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Pause, Play } from "lucide-react";
import { ApiError } from "@/api/client";
import { getTranscript } from "@/api/lessons";
import type { AssessedTopic } from "@/api/lessons";
import { Button } from "@/components/ui/button";
import { PlayerContext } from "./player-context";
import type { Moment } from "./player-context";
import useRecording from "./useRecording";
import Wave from "./Wave";

const speeds = [1, 1.25, 1.5, 2];

type Props = {
    topics?: AssessedTopic[];
    // The text is closed for a student, so the length of the recording comes from the report.
    duration?: number;
    children?: ReactNode;
};

function Player({ topics, duration, children }: Props) {
    const { t } = useTranslation();
    const { lessonId = "" } = useParams();
    const [moment, setMoment] = useState<Moment>();
    const [speed, setSpeed] = useState(1);
    const transcript = useQuery({
        queryKey: ["transcript", lessonId],
        queryFn: () => getTranscript(lessonId),
        staleTime: Infinity,
        enabled: duration === undefined,
    });
    const total = duration ?? transcript.data?.duration_ms;
    const { audio, link, isPlaying, isBroken, play, pause, seek, setRate, renewLink, events } =
        useRecording(lessonId);

    const canPlay = link.isSuccess && total !== undefined && !isBroken;
    const refusal = link.error instanceof ApiError ? link.error.status : 0;
    const closed = { 403: "report.noConsent", 404: "report.noRecording" }[refusal];

    function playMoment(next: Moment) {
        setMoment(next);
        seek(next.ms);
        play();
    }

    function changeSpeed() {
        const next = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
        setRate(next);
        setSpeed(next);
    }

    function retry() {
        if (transcript.isError) {
            transcript.refetch();
        }
        if (link.isError || isBroken) {
            renewLink();
        }
    }

    return (
        <PlayerContext
            value={{ moment, play: canPlay ? playMoment : undefined, transcript: transcript.data }}
        >
            <audio ref={audio} src={link.data} preload="metadata" {...events} />
            {canPlay ? (
                <section
                    aria-label={t("report.recording")}
                    className="mb-6 flex items-center gap-3 rounded-xl border bg-card p-3 before:absolute before:inset-x-0 before:-top-6.25 before:h-6 before:bg-background md:gap-5 md:px-5 [@media(min-height:600px)]:sticky [@media(min-height:600px)]:top-6 [@media(min-height:600px)]:z-10"
                >
                    <Button
                        aria-label={t(isPlaying ? "report.pause" : "report.listen")}
                        onClick={isPlaying ? pause : play}
                        className="size-10 shrink-0 rounded-full"
                    >
                        {isPlaying ? (
                            <Pause className="fill-current" />
                        ) : (
                            <Play className="fill-current" />
                        )}
                    </Button>
                    <Wave
                        audio={audio}
                        duration={total}
                        transcript={transcript.data}
                        topics={topics ?? []}
                        onSeek={(ms) => {
                            setMoment(undefined);
                            seek(ms);
                        }}
                    />
                    <Button
                        variant="secondary"
                        aria-label={t("report.speedNamed", { value: speed.toLocaleString("ru") })}
                        onClick={changeSpeed}
                        className="h-8 w-13 shrink-0 text-xs"
                    >
                        {t("report.speed", { value: speed.toLocaleString("ru") })}
                    </Button>
                </section>
            ) : link.isPending || transcript.isLoading ? (
                <p className="mb-6 rounded-xl border bg-card px-5 py-8 text-sm text-muted-foreground">
                    {t("common.loading")}
                </p>
            ) : (
                <div
                    role={closed ? undefined : "alert"}
                    className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-5 py-4 text-sm"
                >
                    <p>
                        {t(closed ?? (isBroken ? "report.broken" : "report.notLoaded"))}{" "}
                        {transcript.data && t("report.readHint")}
                    </p>
                    {(!closed || transcript.isError) && (
                        <Button variant="outline" onClick={retry}>
                            {t("common.retry")}
                        </Button>
                    )}
                </div>
            )}
            {children}
        </PlayerContext>
    );
}

export default Player;
