export type Status = "red" | "yellow" | "green";
export function getStatus(percent: number): Status {
    if (percent < 50) {
        return "red";
    }
    if (percent < 80) {
        return "yellow";
    }
    return "green";
}
