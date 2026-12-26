const KILOBYTE = 1024;
const MEGABYTE = 1024 * KILOBYTE;

export function fileType(name: string): string {
    return name.slice(name.lastIndexOf(".") + 1).toUpperCase();
}

export function formatSize(bytes: number): string {
    const isSmall = bytes < MEGABYTE;
    return (bytes / (isSmall ? KILOBYTE : MEGABYTE)).toLocaleString("ru", {
        style: "unit",
        unit: isSmall ? "kilobyte" : "megabyte",
        maximumFractionDigits: 1,
    });
}
