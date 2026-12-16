import { http, HttpResponse } from "msw";
import { API_URL } from "@/api/client";
import type { AuthSession, User } from "@/api/client";

const PASSWORD = "12345678";
const MAX_FAILED_LOGINS = 5;
const SESSION_KEY = "mock-user";

const users = [
    createUser("1", "admin@test.kz", "Данияр Абенов", "org_admin"),
    createUser("2", "teacher@test.kz", "Алия Нурланова", "teacher"),
    createUser("3", "student@test.kz", "Айгерим Садыкова", "student"),
    createUser("4", "parent@test.kz", "Гульнара Садыкова", "parent"),
    createUser("5", "system@test.kz", "Ержан Омаров", "system_admin"),
];

const failedLogins = new Map<string, number>();

function createUser(id: string, email: string, full_name: string, role: User["role"]): User {
    return { id, organization_id: "1", email, full_name, report_language: "ru", role };
}

function createSession(user: User): AuthSession {
    return { access_token: `mock-${user.id}`, token_type: "Bearer", expires_in: 900, user };
}

function errorResponse(status: number, code: string) {
    return HttpResponse.json({ error: { code, message: code, request_id: "mock" } }, { status });
}

export const handlers = [
    http.post(`${API_URL}/auth/login`, async ({ request }) => {
        const { email, password } = (await request.json()) as { email: string; password: string };
        const failed = failedLogins.get(email) ?? 0;
        if (failed >= MAX_FAILED_LOGINS) {
            return errorResponse(429, "login_locked");
        }

        const user = users.find((u) => u.email === email);
        if (!user || password !== PASSWORD) {
            failedLogins.set(email, failed + 1);
            return errorResponse(401, "invalid_credentials");
        }

        failedLogins.delete(email);
        sessionStorage.setItem(SESSION_KEY, user.id);
        return HttpResponse.json(createSession(user));
    }),

    // The real refresh token is an HttpOnly cookie. The mock only remembers who signed in.
    http.post(`${API_URL}/auth/refresh`, () => {
        const user = users.find((u) => u.id === sessionStorage.getItem(SESSION_KEY));
        if (!user) {
            return errorResponse(401, "invalid_refresh_token");
        }
        return HttpResponse.json(createSession(user));
    }),

    http.post(`${API_URL}/auth/logout`, () => {
        sessionStorage.removeItem(SESSION_KEY);
        return new HttpResponse(null, { status: 204 });
    }),

    http.get(`${API_URL}/me`, ({ request }) => {
        const token = request.headers.get("Authorization");
        const user = users.find((u) => token === `Bearer mock-${u.id}`);
        if (!user) {
            return errorResponse(401, "unauthorized");
        }
        return HttpResponse.json(user);
    }),
];
