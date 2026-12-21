import { expect, test } from "vitest";
import { initials } from "@/lib/names";

test("two words give two letters", () => {
    expect(initials("Айгерим Садыкова")).toBe("АС");
});

test("one word gives one letter", () => {
    expect(initials("тимур")).toBe("Т");
});

test("extra spaces are ignored", () => {
    expect(initials(" Алия  Нурланова Ерлановна ")).toBe("АН");
});
