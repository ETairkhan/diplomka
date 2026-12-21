import type { ReactNode } from "react";
import Logo from "@/components/Logo";
import AuthPromo from "./AuthPromo";

type Props = {
    children: ReactNode;
};

function AuthLayout({ children }: Props) {
    return (
        <div className="flex min-h-screen bg-card">
            <main className="flex w-full flex-col p-4 sm:p-10 lg:w-1/2">
                <Logo />
                <div className="flex flex-1 items-center justify-center py-10">
                    <div className="w-full max-w-[360px]">{children}</div>
                </div>
            </main>
            <AuthPromo />
        </div>
    );
}

export default AuthLayout;
