import { createContext, useContext } from "react";
import type { AcceptInviteInput, RegisterOrganizationInput, User } from "@/api/client";

type Auth = {
    user: User | null;
    login: (email: string, password: string) => Promise<void>;
    registerOrg: (input: RegisterOrganizationInput) => Promise<void>;
    acceptInvite: (token: string, input: AcceptInviteInput) => Promise<void>;
    logout: () => Promise<void>;
};

export const AuthContext = createContext<Auth | null>(null);

export function useMe(): Auth {
    const auth = useContext(AuthContext);
    if (!auth) {
        throw new Error("useMe must be used within an AuthProvider");
    }
    return auth;
}
