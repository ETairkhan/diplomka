import { createContext, useContext } from "react";
import type { User } from "@/api/client";

type Auth = {
    user: User | null;
    login: (email: string, password: string) => Promise<void>;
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
