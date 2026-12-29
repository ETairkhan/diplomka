const ADULT_AGE = 18;

export function formatDay(date: string): string {
    return new Date(date).toLocaleDateString("ru", { day: "numeric", month: "long" });
}

export function formatDateTime(date: string): string {
    return new Date(date).toLocaleString("ru", { dateStyle: "long", timeStyle: "short" });
}

// The Swedish format is the one that date fields and the server use: 2026-12-28.
export function today(): string {
    return new Date().toLocaleDateString("sv");
}

export function monthAgo(): string {
    const date = new Date();
    date.setDate(date.getDate() - 30);
    return date.toLocaleDateString("sv");
}

export function isToday(date: string): boolean {
    return new Date(date).toDateString() === new Date().toDateString();
}

export function isAdult(birthDate: string): boolean {
    const birthday = new Date(birthDate);
    birthday.setFullYear(birthday.getFullYear() + ADULT_AGE);
    return birthday <= new Date();
}
