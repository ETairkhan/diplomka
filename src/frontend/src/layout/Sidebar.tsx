import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LogOut, Upload } from "lucide-react";
import { useMe } from "@/auth/auth-context";
import useLogout from "@/auth/useLogout";
import Avatar from "@/components/Avatar";
import Logo from "@/components/Logo";
import type { Role } from "@/lib/roles";
import useOrganization from "@/lib/useOrganization";
import ChildList from "./ChildList";
import NavList from "./NavList";

type Props = {
    role: Role;
};

function Sidebar({ role }: Props) {
    const { user } = useMe();
    const { failed, onLogout } = useLogout();
    const { data: organization, isLoading } = useOrganization();
    const { t } = useTranslation();
    const name = user?.full_name ?? "";

    return (
        <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r bg-card px-3 py-4 md:flex">
            <Logo />
            <div className="mt-6 rounded-lg border bg-background px-3 py-1.5">
                {(organization || isLoading) && (
                    <p className="h-[18px] truncate text-[13px] leading-[18px] font-medium">
                        {organization?.name}
                    </p>
                )}
                <p className="text-xs text-muted-foreground">{t("cabinet." + role)}</p>
            </div>

            {role === "teacher" && (
                <Link
                    to="/teacher/upload"
                    className="mt-4 flex h-10 items-center justify-center gap-2 rounded-lg bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90"
                >
                    <Upload className="size-4" />
                    {t("menu.upload")}
                </Link>
            )}

            <div className="mt-4 flex-1 overflow-y-auto">
                {role === "parent" && <ChildList />}
                <NavList role={role} />
            </div>

            {failed && (
                <p role="alert" className="mb-2 px-1 text-sm text-status-red-text">
                    {t("errors.logout")}
                </p>
            )}
            <div className="flex items-center gap-3 border-t pt-4">
                <Avatar name={name} />
                <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{name}</p>
                    <p className="text-xs text-muted-foreground">{t("roles." + role)}</p>
                </div>
                <button
                    type="button"
                    aria-label={t("common.logout")}
                    onClick={onLogout}
                    className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                    <LogOut className="size-4" />
                </button>
            </div>
        </aside>
    );
}

export default Sidebar;
