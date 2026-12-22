import type { ReactNode } from "react";
import Logo from "@/components/Logo";

type Props = {
    children: ReactNode;
};

function CardLayout({ children }: Props) {
    return (
        <main className="flex min-h-screen flex-col bg-background p-4 sm:px-10 sm:pt-8 sm:pb-16">
            <Logo />
            <div className="flex flex-1 items-start justify-center py-10 sm:items-center">
                <div className="w-full max-w-[480px] rounded-xl border bg-card p-6 sm:p-10">
                    {children}
                </div>
            </div>
        </main>
    );
}

export default CardLayout;
