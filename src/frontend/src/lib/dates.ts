const ADULT_AGE = 18;

export function formatDay(date: string): string {
    return new Date(date).toLocaleDateString("ru", { day: "numeric", month: "long" });
}

export function formatDateTime(date: string): string {
    return new Date(date).toLocaleString("ru", { dateStyle: "long", timeStyle: "short" });
}

export function isToday(date: string): boolean {
    return new Date(date).toDateString() === new Date().toDateString();
}

export function isAdult(birthDate: string): boolean {
    const birthday = new Date(birthDate);
    birthday.setFullYear(birthday.getFullYear() + ADULT_AGE);
    return birthday <= new Date();
}
