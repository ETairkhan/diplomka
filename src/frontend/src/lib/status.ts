export type Status = "red" | "yellow" | "green";

export const statusFills = {
    red: "bg-status-red",
    yellow: "bg-status-yellow",
    green: "bg-status-green",
};

export const statusTexts = {
    red: "text-status-red-text",
    yellow: "text-status-yellow-text",
    green: "text-status-green-text",
};

export function getStatus(percent: number): Status {
    if (percent < 50) {
        return "red";
    }
    if (percent < 80) {
        return "yellow";
    }
    return "green";
}
