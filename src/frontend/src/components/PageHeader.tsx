import type { ReactNode } from "react";

type Props = {
    title: string;
    subtitle?: string;
    badge?: ReactNode;
    children?: ReactNode;
};

function PageHeader({ title, subtitle, badge, children }: Props) {
    return (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <h1 className="text-2xl leading-tight font-bold">{title}</h1>
                    {badge}
                </div>
                {subtitle && <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>}
            </div>
            {children}
        </div>
    );
}

export default PageHeader;
