import { expect, test } from "vitest";
import { fileType, formatSize } from "@/lib/files";

test.each([
    [4404019, "4,2 МБ"],
    [20 * 1024 * 1024, "20 МБ"],
    [300, "0,3 кБ"],
])("%d bytes are shown as %s", (bytes, text) => {
    expect(formatSize(bytes).replace(/\s/g, " ")).toBe(text);
});

test.each([
    ["Unit 5 — Travel.pdf", "PDF"],
    ["notes.v2.MD", "MD"],
])("the type of %s is %s", (name, type) => {
    expect(fileType(name)).toBe(type);
});
