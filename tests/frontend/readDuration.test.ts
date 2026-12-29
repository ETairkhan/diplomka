import { afterEach, beforeEach, expect, test, vi } from "vitest";
import readDuration from "@/pages/upload/readDuration";

const video = document.createElement("video");

beforeEach(() => {
    vi.spyOn(document, "createElement").mockReturnValue(video);
    URL.createObjectURL = vi.fn(() => "blob:lesson");
    URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
    vi.restoreAllMocks();
});

test.each([
    [3720.5, 3720.5],
    [NaN, undefined],
])("the browser reads the duration %d as %s", async (duration, expected) => {
    Object.defineProperty(video, "duration", { value: duration, configurable: true });
    const reading = readDuration(new File(["video"], "lesson.mp4"));
    video.dispatchEvent(new Event("loadedmetadata"));
    await expect(reading).resolves.toBe(expected);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:lesson");
});

test.each([
    [3720.5, 3720.5],
    [Infinity, undefined],
])(
    "a recording made in a browser is rewound to learn its duration, %d",
    async (found, expected) => {
        Object.defineProperty(video, "duration", { value: Infinity, configurable: true });
        const reading = readDuration(new File(["video"], "lesson.webm"));
        video.dispatchEvent(new Event("loadedmetadata"));
        expect(URL.revokeObjectURL).not.toHaveBeenCalled();
        Object.defineProperty(video, "duration", { value: found });
        video.dispatchEvent(new Event("seeked"));
        await expect(reading).resolves.toBe(expected);
        expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:lesson");
    }
);

test("a format unknown to the browser has no duration", async () => {
    Object.defineProperty(video, "duration", { value: NaN, configurable: true });
    const reading = readDuration(new File(["video"], "lesson.mkv"));
    video.dispatchEvent(new Event("error"));
    await expect(reading).resolves.toBeUndefined();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:lesson");
});
