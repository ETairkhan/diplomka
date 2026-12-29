import { createContext, useContext } from "react";
import type {
    AcceptInviteInput,
    ProfileInput,
    RegisterOrganizationInput,
    User,
} from "@/api/client";

type Auth = {
    user: User | null;
    login: (email: string, password: string) => Promise<void>;
    registerOrg: (input: RegisterOrganizationInput) => Promise<void>;
    acceptInvite: (token: string, input: AcceptInviteInput) => Promise<void>;
    updateProfile: (input: ProfileInput) => Promise<void>;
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

// For pages behind RequireAuth, where somebody is always signed in.
export function useUser(): User {
    const { user } = useMe();
    if (!user) {
        throw new Error("useUser must be used behind RequireAuth");
    }
    return user;
}
