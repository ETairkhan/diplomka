import type { ReactNode } from "react";
import Logo from "@/components/Logo";
import AuthPromo from "./AuthPromo";

type Props = {
    children: ReactNode;
};

function AuthLayout({ children }: Props) {
    return (
        <div className="flex min-h-screen bg-card">
            <main className="flex w-full flex-col p-4 sm:px-10 sm:pt-8 sm:pb-16 lg:w-1/2">
                <Logo />
                <div className="flex flex-1 justify-center pt-14 pb-4 sm:items-center sm:py-10">
                    <div className="flex w-full flex-col sm:max-w-[360px]">{children}</div>
                </div>
            </main>
            <AuthPromo />
        </div>
    );
}

export default AuthLayout;
