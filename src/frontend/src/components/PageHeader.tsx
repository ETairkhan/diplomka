import type { ReactNode } from "react";

type Props = {
    title: string;
    subtitle?: string;
    children?: ReactNode;
};

function PageHeader({ title, subtitle, children }: Props) {
    return (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
                <h1 className="text-2xl leading-tight font-bold">{title}</h1>
                {subtitle && <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>}
            </div>
            {children}
        </div>
    );
}

export default PageHeader;
