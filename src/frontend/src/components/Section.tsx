import type { ReactNode } from "react";

type Props = {
    title: string;
    children: ReactNode;
};

function Section({ title, children }: Props) {
    return (
        <section className="rounded-xl border bg-card">
            <h2 className="border-b px-6 py-4 font-semibold">{title}</h2>
            {children}
        </section>
    );
}

export default Section;
