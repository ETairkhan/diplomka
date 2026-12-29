const KILOBYTE = 1024;
const MEGABYTE = 1024 * KILOBYTE;
const GIGABYTE = 1024 * MEGABYTE;
const HOUR = 60 * 60 * 1000;

export function fileType(name: string): string {
    return name.slice(name.lastIndexOf(".") + 1).toUpperCase();
}

export function formatSize(bytes: number): string {
    let size = bytes / KILOBYTE;
    let unit = "kilobyte";
    if (bytes >= GIGABYTE) {
        size = bytes / GIGABYTE;
        unit = "gigabyte";
    } else if (bytes >= MEGABYTE) {
        size = bytes / MEGABYTE;
        unit = "megabyte";
    }
    return size.toLocaleString("ru", { style: "unit", unit, maximumFractionDigits: 1 });
}

// Good for up to ten hours, and a recording is much shorter.
export function formatTime(ms: number): string {
    return new Date(ms).toISOString().slice(ms < HOUR ? 14 : 12, 19);
}

export function formatDuration(seconds: number): string {
    return Math.ceil(seconds / 60).toLocaleString("ru", {
        style: "unit",
        unit: "minute",
        unitDisplay: "long",
    });
}
