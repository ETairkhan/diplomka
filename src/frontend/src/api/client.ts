const API_URL = import.meta.env.VITE_API_URL;

export interface User {
    id: string;
    organization_id: string;
    email: string;
    full_name: string;
    report_language: "ru" | "en";
    role: "system_admin" | "org_admin" | "teacher" | "student" | "parent";
}

export interface AuthSession {
    access_token: string;
    token_type: "Bearer";
    expires_in: number;
    user: User;
}

export interface RegisterOrganizationInput {
    organization_name: string;
    full_name: string;
    email: string;
    password: string;
    report_language?: "ru" | "en";
}

interface ErrorResponse {
    error: {
        code: string;
        message: string;
        request_id: string;
    };
}

export class ApiError extends Error {
    constructor(
        message: string,
        public readonly status: number,
        public readonly code: string,
        public readonly requestId: string,
    ) {
        super(message);
        this.name = "ApiError";
    }
}

let accessToken: string | null = null;

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set("Accept", "application/json");
    if (init.body && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
    }

    const response = await fetch(`${API_URL}${path}`, {
        ...init,
        credentials: "include",
        headers,
    });

    if (!response.ok) {
        const body = (await response.json()) as ErrorResponse;
        throw new ApiError(
            body.error.message,
            response.status,
            body.error.code,
            body.error.request_id,
        );
    }

    if (response.status === 204) {
        return undefined as T;
    }
    return response.json() as Promise<T>;
}

function rememberSession(session: AuthSession): AuthSession {
    accessToken = session.access_token;
    return session;
}

export async function getHealth(): Promise<{ status: string; request_id: string }> {
    return request<{ status: string; request_id: string }>("/health");
}

export async function registerOrganization(
    input: RegisterOrganizationInput,
): Promise<AuthSession> {
    const session = await request<AuthSession>("/auth/register-org", {
        method: "POST",
        body: JSON.stringify(input),
    });
    return rememberSession(session);
}

export async function login(email: string, password: string): Promise<AuthSession> {
    const session = await request<AuthSession>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
    });
    return rememberSession(session);
}

export async function refreshSession(): Promise<AuthSession> {
    const session = await request<AuthSession>("/auth/refresh", { method: "POST" });
    return rememberSession(session);
}

export async function logout(): Promise<void> {
    await request<void>("/auth/logout", { method: "POST" });
    accessToken = null;
}

export async function getCurrentUser(): Promise<User> {
    if (!accessToken) {
        throw new Error("No access token; restore the session or sign in first");
    }
    return request<User>("/me", {
        headers: { Authorization: `Bearer ${accessToken}` },
    });
}
