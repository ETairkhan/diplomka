import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { isAdult, monthAgo } from "@/lib/dates";

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-25T12:00:00Z"));
});
afterEach(() => vi.useRealTimers());

test("a person is an adult from the 18th birthday", () => {
    expect(isAdult("2008-12-24")).toBe(true);
    expect(isAdult("2008-12-25")).toBe(true);
    expect(isAdult("2008-12-26")).toBe(false);
});

test("a month ago is 30 days back, also after a short month", () => {
    vi.setSystemTime(new Date("2027-03-31T12:00:00Z"));
    expect(monthAgo()).toBe("2027-03-01");
});
