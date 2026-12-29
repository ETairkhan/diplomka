import { useId } from "react";
import type { ReactNode } from "react";

type Props = {
    title: string;
    action?: ReactNode;
    children: ReactNode;
};

function Section({ title, action, children }: Props) {
    const titleId = useId();

    return (
        <section aria-labelledby={titleId} className="rounded-xl border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-x-4 border-b px-6 py-4">
                <h2 id={titleId} className="font-semibold">
                    {title}
                </h2>
                {action}
            </div>
            {children}
        </section>
    );
}

export default Section;
