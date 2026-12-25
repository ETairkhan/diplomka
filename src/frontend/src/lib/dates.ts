export function formatDay(date: string): string {
    return new Date(date).toLocaleDateString("ru", { day: "numeric", month: "long" });
}
