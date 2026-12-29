import { http, HttpResponse } from "msw";
import { API_URL } from "@/api/client";
import type { CreateInviteInput } from "@/api/client";
import type { SentInvite, TeamMember } from "@/api/team";
import { students } from "./students";
import type { StoredStudent } from "./students";

export type Invitation = Pick<SentInvite, "email" | "full_name" | "role"> & {
    student?: StoredStudent;
};
type StoredInvite = SentInvite & Invitation;

const DAY = 24 * 60 * 60 * 1000;

const team: TeamMember[] = [
    {
        id: "1",
        full_name: "Данияр Абенов",
        email: "admin@test.kz",
        role: "org_admin",
        status: "active",
    },
    {
        id: "2",
        full_name: "Алия Нурланова",
        email: "teacher@test.kz",
        role: "teacher",
        status: "active",
    },
    {
        id: "7",
        full_name: "Ерлан Касымов",
        email: "e.kasymov@test.kz",
        role: "teacher",
        status: "active",
    },
    {
        id: "3",
        full_name: "Айгерим Садыкова",
        email: "student@test.kz",
        role: "student",
        status: "active",
    },
    {
        id: "4",
        full_name: "Гульнара Садыкова",
        email: "parent@test.kz",
        role: "parent",
        status: "active",
    },
];

let invites: StoredInvite[] = [
    {
        id: "1",
        full_name: "Дана Омарова",
        email: "d.omarova@test.kz",
        role: "teacher",
        status: "pending",
        expires_at: daysFromNow(5),
    },
    {
        id: "2",
        full_name: "Асель Ержанова",
        email: "a.erzhanova@test.kz",
        role: "parent",
        status: "expired",
        expires_at: daysFromNow(-2),
        student: students[3],
    },
    {
        id: "3",
        full_name: "Гульнара Садыкова",
        email: "parent@test.kz",
        role: "parent",
        status: "accepted",
        expires_at: daysFromNow(-10),
    },
];

function daysFromNow(days: number): string {
    return new Date(Date.now() + days * DAY).toISOString();
}

// The mocks forget everything on a reload, so the link itself keeps the invitation.
function createLink({ id, expires_at, email, full_name, role, student }: StoredInvite) {
    const invitation: Invitation = { email, full_name, role, student };
    const invite_url = "/invite/" + encodeURIComponent(JSON.stringify(invitation));
    return HttpResponse.json({ id, invite_url, expires_at }, { status: 201 });
}

export const teamHandlers = [
    http.get(`${API_URL}/team`, () => HttpResponse.json(team)),

    http.get(`${API_URL}/invites`, () => HttpResponse.json(invites)),

    http.post(`${API_URL}/invites`, async ({ request }) => {
        const input = (await request.json()) as CreateInviteInput;
        const student = students.find((s) => s.id === input.student_id);
        const invite: StoredInvite = {
            id: crypto.randomUUID(),
            full_name: input.full_name ?? student?.full_name ?? "",
            email: input.email,
            role: input.role,
            status: "pending",
            expires_at: daysFromNow(7),
            student,
        };
        invites = [invite, ...invites];
        return createLink(invite);
    }),

    http.post(`${API_URL}/invites/:id/resend`, ({ params }) => {
        const invite = invites.find(({ id }) => id === params.id);
        if (!invite) {
            const error = { code: "not_found", message: "", request_id: "mock" };
            return HttpResponse.json({ error }, { status: 404 });
        }
        const renewed: StoredInvite = {
            ...invite,
            status: "pending",
            expires_at: daysFromNow(7),
        };
        invites = invites.map((other) => (other === invite ? renewed : other));
        return createLink(renewed);
    }),
];
