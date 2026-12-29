import { expect, test } from "vitest";
import { fileType, formatDuration, formatSize } from "@/lib/files";

test.each([
    [4404019, "4,2 МБ"],
    [20 * 1024 * 1024, "20 МБ"],
    [300, "0,3 кБ"],
    [1.4 * 1024 ** 3, "1,4 ГБ"],
])("%d bytes are shown as %s", (bytes, text) => {
    expect(formatSize(bytes).replace(/\s/g, " ")).toBe(text);
});

test.each([
    ["Unit 5 — Travel.pdf", "PDF"],
    ["notes.v2.MD", "MD"],
])("the type of %s is %s", (name, type) => {
    expect(fileType(name)).toBe(type);
});

test.each([
    [62 * 60, "62 минуты"],
    [21 * 60 - 20, "21 минута"],
    [15, "1 минута"],
])("%d seconds are shown as %s", (seconds, text) => {
    expect(formatDuration(seconds).replace(/\s/g, " ")).toBe(text);
});
