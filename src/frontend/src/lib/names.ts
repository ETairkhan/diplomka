export function initials(name: string): string {
    const words = name.split(" ").filter((w) => w !== "");
    return words
        .slice(0, 2)
        .map((w) => w[0].toUpperCase())
        .join("");
}
