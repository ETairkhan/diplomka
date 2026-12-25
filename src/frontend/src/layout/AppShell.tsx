import { Outlet } from "react-router-dom";
import type { Role } from "@/lib/roles";
import BottomNav from "./BottomNav";
import MobileHeader from "./MobileHeader";
import Sidebar from "./Sidebar";

type Props = {
    role: Role;
};

function AppShell({ role }: Props) {
    return (
        <div className="min-h-screen bg-background">
            <Sidebar role={role} />
            <MobileHeader role={role} />
            <main className="px-4 pt-6 pb-24 md:ml-60 md:px-6 md:py-10">
                <Outlet />
            </main>
            <BottomNav role={role} />
        </div>
    );
}

export default AppShell;
