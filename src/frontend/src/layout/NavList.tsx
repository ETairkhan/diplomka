import { Fragment } from "react";
import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { Role } from "@/lib/roles";
import { menus } from "./menus";
import useMenuLink from "./useMenuLink";

type Props = {
    role: Role;
};

function NavList({ role }: Props) {
    const { t } = useTranslation();
    const linkTo = useMenuLink(role);
    const items = menus[role];

    return (
        <nav className="flex flex-col gap-1">
            {items.map((item, i) => (
                <Fragment key={item.path}>
                    {item.group && (i === 0 || item.group !== items[i - 1].group) && (
                        <p className="mt-4 px-3 pb-1 text-xs font-medium uppercase text-muted-foreground">
                            {t(item.group)}
                        </p>
                    )}
                    <NavLink
                        to={linkTo(item.path)}
                        className={({ isActive }) =>
                            "flex items-center gap-3 rounded-lg px-3 py-2 text-sm " +
                            (isActive
                                ? "bg-accent font-medium text-primary"
                                : "text-slate-600 hover:bg-secondary")
                        }
                    >
                        <item.icon className="size-4" />
                        {t(item.label)}
                    </NavLink>
                </Fragment>
            ))}
        </nav>
    );
}

export default NavList;
