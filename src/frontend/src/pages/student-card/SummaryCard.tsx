import type { ReactNode } from "react";

type Props = {
    label: string;
    value: string;
    children?: ReactNode;
};

function SummaryCard({ label, value, children }: Props) {
    return (
        <section className="rounded-xl border bg-card px-4 py-5 md:px-6">
            <p className="text-[13px] text-muted-foreground">{label}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs wrap-anywhere">
                <p className="text-2xl leading-tight font-bold">{value}</p>
                {children}
            </div>
        </section>
    );
}

export default SummaryCard;
