import { z } from "zod";
import upload from "./upload";

export const API_URL = import.meta.env.VITE_API_URL || "/api";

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

export interface AcceptInviteInput {
    password: string;
    report_language: "ru" | "en";
}

export interface ProfileInput {
    full_name?: string;
    report_language?: "ru" | "en";
}

export interface CreateInviteInput {
    email: string;
    full_name?: string;
    role: "teacher" | "student" | "parent";
    student_id?: string;
}

export interface InviteLink {
    invite_url: string;
    expires_at: string;
}

const inviteResponse = z.object({
    email: z.email(),
    role: z.enum(["teacher", "student", "parent"]),
    org_name: z.string(),
    inviter_name: z.string(),
    student_name: z.string().optional(),
});

export type InviteInfo = z.infer<typeof inviteResponse>;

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
        public readonly requestId: string
    ) {
        super(message);
        this.name = "ApiError";
    }
}

let accessToken: string | null = null;
let refreshing: Promise<AuthSession> | null = null;

async function send(
    path: string,
    init: RequestInit,
    onProgress?: (percent: number) => void
): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set("Accept", "application/json");
    // For a form with a file the browser sets the type itself, together with the boundary.
    if (typeof init.body === "string") {
        headers.set("Content-Type", "application/json");
    }
    if (accessToken) {
        headers.set("Authorization", `Bearer ${accessToken}`);
    }
    const url = API_URL + path;
    const options: RequestInit = { ...init, credentials: "include", headers };
    return onProgress ? upload(url, options, onProgress) : fetch(url, options);
}

export async function request<T>(
    path: string,
    init: RequestInit = {},
    onProgress?: (percent: number) => void
): Promise<T> {
    let response = await send(path, init, onProgress);

    // On /auth/* a 401 means a wrong password or a dead refresh token, not an expired access token.
    if (response.status === 401 && !path.startsWith("/auth/")) {
        await refreshSession();
        response = await send(path, init, onProgress);
    }

    if (!response.ok) {
        // A proxy can answer 502 with an HTML page instead of the API error format.
        const body = (await response.json().catch(() => null)) as ErrorResponse | null;
        throw new ApiError(
            body?.error?.message ?? response.statusText,
            response.status,
            body?.error?.code ?? "unknown_error",
            body?.error?.request_id ?? ""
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

export async function registerOrganization(input: RegisterOrganizationInput): Promise<AuthSession> {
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

async function requestRefresh(): Promise<AuthSession> {
    const refresh = () => request<AuthSession>("/auth/refresh", { method: "POST" });
    // All tabs share one cookie, so they must take turns. Web Locks need https or localhost.
    return navigator.locks ? navigator.locks.request("auth-refresh", refresh) : refresh();
}

// The refresh token is single-use, so parallel callers must share one request.
export function refreshSession(): Promise<AuthSession> {
    refreshing ??= requestRefresh()
        .then(rememberSession)
        .finally(() => {
            refreshing = null;
        });
    return refreshing;
}

export async function logout(): Promise<void> {
    await request<void>("/auth/logout", { method: "POST" });
    accessToken = null;
}

export async function getInvite(token: string): Promise<InviteInfo> {
    const invite = await request<unknown>(`/invites/${encodeURIComponent(token)}`);
    return inviteResponse.parse(invite);
}

export async function createInvite(input: CreateInviteInput): Promise<InviteLink> {
    return request<InviteLink>("/invites", {
        method: "POST",
        body: JSON.stringify(input),
    });
}

export async function acceptInvite(token: string, input: AcceptInviteInput): Promise<AuthSession> {
    const session = await request<AuthSession>(`/invites/${encodeURIComponent(token)}/accept`, {
        method: "POST",
        body: JSON.stringify(input),
    });
    return rememberSession(session);
}

export async function getCurrentUser(): Promise<User> {
    return request<User>("/me");
}

export async function updateProfile(input: ProfileInput): Promise<User> {
    return request<User>("/me", {
        method: "PATCH",
        body: JSON.stringify(input),
    });
}
