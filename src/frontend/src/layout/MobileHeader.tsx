import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMe } from "@/auth/auth-context";
import useLogout from "@/auth/useLogout";
import Avatar from "@/components/Avatar";
import Logo from "@/components/Logo";
import type { Role } from "@/lib/roles";

type Props = {
    role: Role;
};

function MobileHeader({ role }: Props) {
    const { user } = useMe();
    const { failed, onLogout } = useLogout();
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const name = user?.full_name ?? "";

    return (
        <header className="relative flex h-14 items-center justify-between border-b bg-card px-4 md:hidden">
            <Logo />
            <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
                className="rounded-full"
            >
                <Avatar name={name} />
                <span className="sr-only">{t("common.menu")}</span>
            </button>

            {open && (
                <div className="absolute top-14 right-4 z-20 w-56 rounded-lg border bg-card p-3 shadow-md">
                    <p className="truncate text-sm font-medium">{name}</p>
                    <p className="text-xs text-muted-foreground">{t("roles." + role)}</p>
                    {failed && (
                        <p role="alert" className="mt-2 text-sm text-status-red-text">
                            {t("errors.logout")}
                        </p>
                    )}
                    <button
                        type="button"
                        onClick={onLogout}
                        className="mt-3 w-full rounded-md border py-2 text-sm hover:bg-secondary"
                    >
                        {t("common.logout")}
                    </button>
                </div>
            )}
        </header>
    );
}

export default MobileHeader;
