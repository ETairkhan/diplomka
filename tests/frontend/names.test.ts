import { expect, test } from "vitest";
import { fillNames, initials } from "@/lib/names";

test("two words give two letters", () => {
    expect(initials("Айгерим Садыкова")).toBe("АС");
});

test("one word gives one letter", () => {
    expect(initials("тимур")).toBe("Т");
});

test("extra spaces are ignored", () => {
    expect(initials(" Алия  Нурланова Ерлановна ")).toBe("АН");
});

test("fillNames puts names into the consent text and keeps unknown marks", () => {
    expect(fillNames("Я, {{signer}}, родитель ученика {{student}}", { signer: "Анна" })).toBe(
        "Я, Анна, родитель ученика {{student}}"
    );
});
