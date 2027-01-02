import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import type WaveSurfer from "wavesurfer.js";
import type { AssessedTopic, Transcript } from "@/api/lessons";
import { formatTime } from "@/lib/files";
import { usePlayer } from "./player-context";

const BARS = 300;

const markColors = {
    correct: "bg-status-green",
    mistake: "bg-status-red",
    repeat_request: "bg-status-yellow",
    no_answer: "bg-status-red",
};

// The recording can be a video of two gigabytes, so the wave shows how much was said, not the sound.
function speechPeaks({ duration_ms, segments }: Transcript): number[] {
    const length = duration_ms / BARS;
    const peaks = new Array<number>(BARS).fill(0);
    for (const { start_ms, end_ms } of segments.flatMap(({ words }) => words)) {
        const bar = Math.min(Math.floor(start_ms / length), BARS - 1);
        peaks[bar] += (end_ms - start_ms) / length;
    }
    return peaks;
}

type Props = {
    audio: RefObject<HTMLAudioElement | null>;
    duration: number;
    transcript?: Transcript;
    topics: AssessedTopic[];
    onSeek: (ms: number) => void;
};

function Wave({ audio, duration, transcript, topics, onSeek }: Props) {
    const { t } = useTranslation();
    const { moment } = usePlayer();
    const container = useRef<HTMLDivElement>(null);
    const [position, setPosition] = useState(0);
    const total = formatTime(duration);
    const place = (ms: number) => Math.min((ms / duration) * 100, 100) + "%";

    useEffect(() => {
        const media = audio.current!;
        const update = () => setPosition(media.currentTime * 1000);
        media.addEventListener("timeupdate", update);
        return () => media.removeEventListener("timeupdate", update);
    }, [audio]);

    useEffect(() => {
        if (!transcript) {
            return;
        }
        let wave: WaveSurfer | undefined;
        let isClosed = false;
        import("wavesurfer.js").then(({ default: WaveSurfer }) => {
            if (isClosed) {
                return;
            }
            wave = WaveSurfer.create({
                container: container.current!,
                media: audio.current!,
                peaks: [speechPeaks(transcript)],
                duration: transcript.duration_ms / 1000,
                height: 32,
                barWidth: 2,
                barGap: 2,
                barRadius: 2,
                barMinHeight: 2,
                waveColor: "#bfdbfe",
                progressColor: "#2563eb",
                interact: false,
            });
        });
        return () => {
            isClosed = true;
            wave?.destroy();
        };
    }, [audio, transcript]);

    return (
        <div className="relative min-w-0 flex-1">
            {moment && (
                <p
                    className="absolute -top-8 max-w-full truncate rounded-md bg-slate-900 px-3 py-1 text-xs text-white"
                    style={{ left: place(moment.ms), translate: "-" + place(moment.ms) }}
                >
                    {formatTime(moment.ms)} · {moment.text}
                </p>
            )}
            <div className="relative rounded-sm has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
                {transcript ? (
                    <div ref={container} aria-hidden className="h-8" />
                ) : (
                    <div aria-hidden className="flex h-8 items-center">
                        <div className="h-1.5 w-full rounded-full bg-blue-200">
                            <div
                                className="h-full rounded-full bg-primary"
                                style={{ width: place(position) }}
                            />
                        </div>
                    </div>
                )}
                <input
                    type="range"
                    aria-label={t("report.position")}
                    aria-valuetext={t("report.time", { time: formatTime(position), total })}
                    max={duration}
                    step={5000}
                    value={position}
                    onChange={(event) => {
                        const ms = Number(event.target.value);
                        setPosition(ms);
                        onSeek(ms);
                    }}
                    className="absolute inset-0 size-full cursor-pointer opacity-0"
                />
            </div>
            <div aria-hidden className="relative mt-1.5 h-2">
                {topics
                    .flatMap(({ evidence }) => evidence)
                    .map(({ start_ms, kind, quote }) => (
                        <span
                            key={start_ms + quote}
                            className={
                                "absolute size-1.5 -translate-x-1/2 rounded-full " +
                                markColors[kind]
                            }
                            style={{ left: place(start_ms) }}
                        />
                    ))}
            </div>
            <p aria-hidden className="flex justify-between text-xs text-muted-foreground">
                <span className="text-primary">{formatTime(position)}</span>
                <span>{total}</span>
            </p>
        </div>
    );
}

export default Wave;
