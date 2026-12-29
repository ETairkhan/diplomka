import type { Transcript } from "@/api/lessons";
import { analysisOf } from "./analyses";

const SECONDS = 62 * 60 + 14;
const PAUSE = 9000;

const phrases = [
    "Давайте посмотрим на следующую картинку",
    "Okay, I see two people at the airport",
    "Good. What have they already done?",
    "Они уже прошли регистрацию",
    "And now the same in English, please",
    "They have already checked in",
    "Отлично, так и запишем",
    "Можно ещё раз, я не успела",
    "Of course. They have already checked in, but they have not found their gate yet",
    "Yes",
];

export function transcriptOf(lessonId: string): Transcript {
    const quotes = new Map(
        analysisOf(lessonId)
            .topics.flatMap(({ evidence }) => evidence)
            .map(({ start_ms, quote }) => [start_ms, quote])
    );
    const starts = Array.from(
        { length: Math.floor((SECONDS * 1000) / PAUSE) },
        (_, i) => i * PAUSE
    );
    return {
        duration_ms: SECONDS * 1000,
        speakers: [
            { label: "SPEAKER_00", role: "teacher" },
            { label: "SPEAKER_01", role: "student" },
        ],
        segments: [...starts, ...quotes.keys()]
            .sort((a, b) => a - b)
            .map((start_ms, i) => {
                const text = quotes.get(start_ms) ?? phrases[i % phrases.length];
                return {
                    speaker: quotes.has(start_ms) || i % 2 ? "SPEAKER_01" : "SPEAKER_00",
                    start_ms,
                    text,
                    words: text.split(" ").map((_, word) => ({
                        start_ms: start_ms + word * 500,
                        end_ms: start_ms + word * 500 + 400,
                    })),
                };
            }),
    };
}

const RATE = 8000;
const HEADER_SIZE = 44;

function createWavHeader(size: number): ArrayBuffer {
    const view = new DataView(new ArrayBuffer(HEADER_SIZE));
    const write = (offset: number, text: string) =>
        [...text].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)));
    write(0, "RIFF");
    view.setUint32(4, HEADER_SIZE - 8 + size, true);
    write(8, "WAVEfmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, RATE, true);
    view.setUint32(28, RATE, true);
    view.setUint16(32, 1, true);
    view.setUint16(34, 8, true);
    write(36, "data");
    view.setUint32(40, size, true);
    return view.buffer;
}

// A quiet click every second: enough to hear that the recording is playing.
export function createRecording(): Blob {
    const second = new Uint8Array(RATE).map((_, i) => 128 + (i < 200 ? 20 * Math.sin(i / 3) : 0));
    const sound = new Array<Uint8Array<ArrayBuffer>>(SECONDS).fill(second);
    return new Blob([createWavHeader(SECONDS * RATE), ...sound], { type: "audio/wav" });
}
