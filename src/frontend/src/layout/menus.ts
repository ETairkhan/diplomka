import {
    BookOpen,
    Building2,
    CirclePlay,
    FileText,
    House,
    MapIcon,
    SlidersHorizontal,
    UserCog,
    Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Role } from "@/lib/roles";

export type MenuItem = {
    path: string;
    label: string;
    icon: LucideIcon;
    short?: string;
    group?: string;
};

export const menus: Record<Role, MenuItem[]> = {
    system_admin: [
        {
            path: "organizations",
            label: "menu.organizations",
            short: "menu.organizations",
            icon: Building2,
        },
    ],
    org_admin: [
        { path: "students", label: "menu.students", short: "menu.students", icon: Users },
        { path: "subjects", label: "menu.subjects", short: "menu.materials", icon: BookOpen },
        { path: "team", label: "menu.team", short: "menu.team", icon: UserCog },
        {
            path: "settings",
            label: "menu.settings",
            short: "menu.settings",
            icon: SlidersHorizontal,
        },
    ],
    teacher: [
        { path: "students", label: "menu.students", short: "menu.students", icon: Users },
        { path: "lessons", label: "menu.lessons", short: "menu.lessons", icon: CirclePlay },
        { path: "subjects", label: "menu.subjects", short: "menu.materials", icon: BookOpen },
        { path: "team", label: "menu.team", icon: UserCog, group: "menu.groupOrg" },
        {
            path: "settings",
            label: "menu.settings",
            short: "menu.settings",
            icon: SlidersHorizontal,
            group: "menu.groupOrg",
        },
    ],
    student: [
        { path: "lessons", label: "menu.myLessons", short: "menu.lessons", icon: CirclePlay },
        { path: "map", label: "menu.knowledgeMap", short: "menu.map", icon: MapIcon },
        {
            path: "settings",
            label: "menu.settings",
            short: "menu.settings",
            icon: SlidersHorizontal,
        },
    ],
    parent: [
        { path: "home", label: "menu.home", short: "menu.home", icon: House },
        { path: "reports", label: "menu.reports", short: "menu.reportsShort", icon: FileText },
        { path: "map", label: "menu.knowledgeMap", short: "menu.map", icon: MapIcon },
        {
            path: "settings",
            label: "menu.settingsConsent",
            short: "menu.settings",
            icon: SlidersHorizontal,
        },
    ],
};
