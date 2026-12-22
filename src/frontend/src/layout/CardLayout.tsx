import type { ReactNode } from "react";
import Logo from "@/components/Logo";

type Props = {
    children: ReactNode;
};

function CardLayout({ children }: Props) {
    return (
        <main className="min-h-screen bg-background p-4 sm:p-10">
            <Logo />
            <div className="flex justify-center py-10 sm:py-24">
                <div className="w-full max-w-[480px] rounded-xl border bg-card p-6 sm:p-10">
                    {children}
                </div>
            </div>
        </main>
    );
}

export default CardLayout;
