import type { User } from "@/api/client";

export type Role = User["role"];

const homes: Record<Role, string> = {
    system_admin: "/system-admin",
    org_admin: "/org",
    teacher: "/teacher",
    student: "/student",
    parent: "/parent",
};

export function homeFor(role: Role): string {
    return homes[role];
}
