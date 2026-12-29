import type { ReactNode } from "react";

const colors = {
    red: "bg-status-red-bg text-status-red-text",
    yellow: "bg-status-yellow-bg text-status-yellow-text",
    green: "bg-status-green-bg text-status-green-text",
    blue: "bg-accent text-primary",
    gray: "bg-secondary text-slate-600",
};

const dots = {
    red: "bg-status-red",
    yellow: "bg-status-yellow",
    green: "bg-status-green",
    blue: "bg-primary",
    gray: "bg-muted-foreground",
};

type Props = {
    color: keyof typeof colors;
    plain?: boolean;
    children: ReactNode;
};

function Badge({ color, plain, children }: Props) {
    return (
        <span
            className={
                "inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap " +
                colors[color]
            }
        >
            {!plain && <span className={"size-1.5 rounded-full " + dots[color]} />}
            {children}
        </span>
    );
}

export default Badge;
