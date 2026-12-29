import { http, HttpResponse } from "msw";
import { API_URL } from "@/api/client";
import type {
    AcceptInviteInput,
    AuthSession,
    ProfileInput,
    RegisterOrganizationInput,
    User,
} from "@/api/client";
import { consentHandlers } from "./consents";
import { lessonHandlers } from "./lessons";
import { materialHandlers } from "./materials";
import { organization, organizationHandlers } from "./organization";
import { ownStudents, parents, studentHandlers, students } from "./students";
import { subjectHandlers } from "./subjects";
import { teamHandlers } from "./team";
import type { Invitation } from "./team";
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

const demoInvitation: Invitation = {
    email: "new.parent@test.kz",
    full_name: "Динара Тулегенова",
    role: "parent",
    student: students[5],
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

function currentUser(request: Request) {
    const token = request.headers.get("Authorization");
    return users.find((u) => token === `Bearer mock-${u.id}`);
}

function errorResponse(status: number, code: string) {
    return HttpResponse.json({ error: { code, message: code, request_id: "mock" } }, { status });
}

function findInvitation(token: string): Invitation | null {
    if (token === "demo") {
        return demoInvitation;
    }
    try {
        const invitation = JSON.parse(token) as Invitation;
        return invitation.email ? invitation : null;
    } catch {
        return null;
    }
}

export const handlers = [
    ...consentHandlers,
    ...lessonHandlers,
    ...materialHandlers,
    ...organizationHandlers,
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
        organization.name = input.organization_name;
        ownStudents.set(id, []);
        passwords.set(user.email, input.password);
        return startSession(user, 201);
    }),

    http.get<{ token: string }>(`${API_URL}/invites/:token`, ({ params }) => {
        const invitation = findInvitation(params.token);
        if (!invitation) {
            return errorResponse(410, "invitation_unavailable");
        }
        const { email, role, student } = invitation;
        return HttpResponse.json({
            email,
            role,
            org_name: organization.name,
            inviter_name: "Данияр Абенов",
            student_name: student?.full_name,
        });
    }),

    http.post<{ token: string }, AcceptInviteInput>(
        `${API_URL}/invites/:token/accept`,
        async ({ params, request }) => {
            const invitation = findInvitation(params.token);
            if (!invitation) {
                return errorResponse(410, "invitation_unavailable");
            }

            const { email, full_name, role, student } = invitation;
            const input = await request.json();
            let user = users.find((u) => u.email === email);
            if (!user) {
                const id = String(users.length + 1);
                user = createUser(id, email, full_name, role);
                users.push(user);
                ownStudents.set(id, student ? [student.id] : []);
                if (role === "parent") {
                    parents.add(id);
                }
            }
            if (student && !students.some(({ id }) => id === student.id)) {
                students.push(student);
            }
            user.report_language = input.report_language;
            passwords.set(user.email, input.password);
            return startSession(user, 201);
        }
    ),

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
        const user = currentUser(request);
        return user ? HttpResponse.json(user) : errorResponse(401, "unauthorized");
    }),

    http.patch<never, ProfileInput>(`${API_URL}/me`, async ({ request }) => {
        const user = currentUser(request);
        if (!user) {
            return errorResponse(401, "unauthorized");
        }
        return HttpResponse.json(Object.assign(user, await request.json()));
    }),
];
