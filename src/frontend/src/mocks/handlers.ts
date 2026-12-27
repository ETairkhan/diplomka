import { http, HttpResponse } from "msw";
import { API_URL } from "@/api/client";
import type { AcceptInviteInput, AuthSession, RegisterOrganizationInput, User } from "@/api/client";
import { consentHandlers } from "./consents";
import { lessonHandlers } from "./lessons";
import { materialHandlers } from "./materials";
import { ownStudents, studentHandlers } from "./students";
import { subjectHandlers } from "./subjects";
import { teamHandlers } from "./team";
import { topicHandlers } from "./topics";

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

const invite = {
    email: "new.parent@test.kz",
    role: "parent",
    org_name: "Bilim",
    inviter_name: "Алия Нурланова",
    student_name: "Самал Тулегенова",
};

const failedLogins = new Map<string, number>();
const passwords = new Map<string, string>();

function createUser(id: string, email: string, full_name: string, role: User["role"]): User {
    return { id, organization_id: "1", email, full_name, report_language: "ru", role };
}

function createSession(user: User): AuthSession {
    return { access_token: `mock-${user.id}`, token_type: "Bearer", expires_in: 900, user };
}

function startSession(user: User, status = 200) {
    sessionStorage.setItem(SESSION_KEY, user.id);
    return HttpResponse.json(createSession(user), { status });
}

function errorResponse(status: number, code: string) {
    return HttpResponse.json({ error: { code, message: code, request_id: "mock" } }, { status });
}

export const handlers = [
    ...consentHandlers,
    ...lessonHandlers,
    ...materialHandlers,
    ...studentHandlers,
    ...subjectHandlers,
    ...teamHandlers,
    ...topicHandlers,
    http.post(`${API_URL}/auth/login`, async ({ request }) => {
        const { email, password } = (await request.json()) as { email: string; password: string };
        const failed = failedLogins.get(email) ?? 0;
        if (failed >= MAX_FAILED_LOGINS) {
            return errorResponse(429, "login_locked");
        }

        const user = users.find((u) => u.email === email);
        if (!user || password !== (passwords.get(email) ?? PASSWORD)) {
            failedLogins.set(email, failed + 1);
            return errorResponse(401, "invalid_credentials");
        }

        failedLogins.delete(email);
        return startSession(user);
    }),

    http.post(`${API_URL}/auth/register-org`, async ({ request }) => {
        const input = (await request.json()) as RegisterOrganizationInput;
        if (users.some((u) => u.email === input.email)) {
            return errorResponse(409, "email_already_registered");
        }

        const id = String(users.length + 1);
        const user = createUser(id, input.email, input.full_name, "org_admin");
        users.push(user);
        ownStudents.set(id, []);
        passwords.set(user.email, input.password);
        return startSession(user, 201);
    }),

    http.get(`${API_URL}/invites/:token`, ({ params }) => {
        if (params.token !== "demo") {
            return errorResponse(410, "invitation_unavailable");
        }
        return HttpResponse.json(invite);
    }),

    http.post(`${API_URL}/invites/:token/accept`, async ({ params, request }) => {
        if (params.token !== "demo") {
            return errorResponse(410, "invitation_unavailable");
        }

        const input = (await request.json()) as AcceptInviteInput;
        let user = users.find((u) => u.email === invite.email);
        if (!user) {
            const id = String(users.length + 1);
            user = createUser(id, invite.email, "Динара Тулегенова", "parent");
            users.push(user);
            ownStudents.set(id, ["6"]);
        }
        user.report_language = input.report_language;
        passwords.set(user.email, input.password);
        return startSession(user, 201);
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
