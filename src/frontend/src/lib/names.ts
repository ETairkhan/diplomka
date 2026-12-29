export function firstName(name: string): string {
    return name.split(" ")[0];
}

export function initials(name: string): string {
    const words = name.split(" ").filter((w) => w !== "");
    return words
        .slice(0, 2)
        .map((w) => w[0].toUpperCase())
        .join("");
}

export function fillNames(text: string, names: Record<string, string>): string {
    return text.replace(/{{(\w+)}}/g, (mark, key) => names[key] ?? mark);
}
