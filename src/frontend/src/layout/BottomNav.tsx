import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { homeFor } from "@/lib/roles";
import type { Role } from "@/lib/roles";
import { menus } from "./menus";

type Props = {
    role: Role;
};

function BottomNav({ role }: Props) {
    const { t } = useTranslation();
    const base = homeFor(role);

    return (
        <nav className="fixed inset-x-0 bottom-0 z-10 flex border-t bg-card md:hidden">
            {menus[role].map(
                (item) =>
                    item.short && (
                        <NavLink
                            key={item.path}
                            to={base + "/" + item.path}
                            className={({ isActive }) =>
                                "flex flex-1 flex-col items-center gap-1 py-2 text-xs " +
                                (isActive ? "text-primary" : "text-muted-foreground")
                            }
                        >
                            <item.icon className="size-6" />
                            {t(item.short)}
                        </NavLink>
                    )
            )}
        </nav>
    );
}

export default BottomNav;
