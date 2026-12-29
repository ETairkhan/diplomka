import { useRef, useState } from "react";
import type { SyntheticEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { getRecordingUrl } from "@/api/lessons";

const LINK_LIFETIME = 15 * 60 * 1000;

type Progress = {
    currentTime: number;
    paused: boolean;
};

function useRecording(lessonId: string) {
    const audio = useRef<HTMLAudioElement>(null);
    // What to go back to when a new link comes instead of an expired one.
    const interrupted = useRef<Progress>(undefined);
    const [isPlaying, setIsPlaying] = useState(false);
    const [isBroken, setIsBroken] = useState(false);
    const link = useQuery({
        queryKey: ["recording", lessonId],
        queryFn: () => getRecordingUrl(lessonId),
        // Every answer has a new link, and a new link would interrupt the sound.
        staleTime: Infinity,
        // A deleted recording is an ordinary answer, there is no need to ask again.
        retry: false,
    });

    // The teacher can use the player while a new link is on its way.
    function remember(change: Partial<Progress>) {
        if (interrupted.current) {
            Object.assign(interrupted.current, change);
        }
    }

    function seek(ms: number) {
        const currentTime = ms / 1000;
        audio.current!.currentTime = currentTime;
        remember({ currentTime });
    }

    function pause() {
        audio.current!.pause();
        remember({ paused: true });
    }

    function play() {
        remember({ paused: false });
        // A failure also comes as an error event of the element.
        audio.current!.play().catch(() => {});
    }

    function setRate(rate: number) {
        // A new link resets the speed to the default one.
        audio.current!.defaultPlaybackRate = rate;
        audio.current!.playbackRate = rate;
    }

    function renewLink() {
        const { currentTime, paused } = audio.current!;
        interrupted.current ??= { currentTime, paused };
        setIsBroken(false);
        link.refetch();
    }

    return {
        audio,
        link,
        isPlaying,
        isBroken,
        play,
        pause,
        seek,
        setRate,
        renewLink,
        events: {
            onPlay: () => setIsPlaying(true),
            onPause: () => setIsPlaying(false),
            // A new link stops the sound without a pause event.
            onEmptied: () => setIsPlaying(false),
            onError: () => {
                if (Date.now() - link.dataUpdatedAt > LINK_LIFETIME) {
                    renewLink();
                } else {
                    setIsBroken(true);
                }
            },
            onLoadedMetadata: ({ currentTarget }: SyntheticEvent<HTMLAudioElement>) => {
                if (!interrupted.current) {
                    return;
                }
                const { currentTime, paused } = interrupted.current;
                interrupted.current = undefined;
                currentTarget.currentTime = currentTime;
                if (!paused) {
                    play();
                }
            },
        },
    };
}

export default useRecording;
