import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import * as client from "@/api/client";
import type {
    AcceptInviteInput,
    ProfileInput,
    RegisterOrganizationInput,
    User,
} from "@/api/client";
import { AuthContext } from "./auth-context";

type Props = {
    children: ReactNode;
};

export function AuthProvider({ children }: Props) {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const [user, setUser] = useState<User | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        client
            .refreshSession()
            .then((session) => setUser(session.user))
            .catch(() => setUser(null))
            .finally(() => setLoading(false));
    }, []);

    async function login(email: string, password: string) {
        const session = await client.login(email, password);
        setUser(session.user);
    }

    async function registerOrg(input: RegisterOrganizationInput) {
        const session = await client.registerOrganization(input);
        setUser(session.user);
    }

    async function acceptInvite(token: string, input: AcceptInviteInput) {
        const session = await client.acceptInvite(token, input);
        setUser(session.user);
    }

    async function updateProfile(input: ProfileInput) {
        const saved = await client.updateProfile(input);
        // The answer can come after signing out and must not open the cabinet again.
        setUser((current) => (current?.id === saved.id ? saved : current));
    }

    async function logout() {
        await client.logout();
        queryClient.clear();
        setUser(null);
    }

    if (loading) {
        return <p className="p-8 text-muted-foreground">{t("common.loading")}</p>;
    }

    return (
        <AuthContext value={{ user, login, registerOrg, acceptInvite, updateProfile, logout }}>
            {children}
        </AuthContext>
    );
}

export default AuthProvider;
