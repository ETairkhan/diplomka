import { http, HttpResponse } from "msw";
import { API_URL } from "@/api/client";
import type { CreateInviteInput } from "@/api/client";
import type { SentInvite, TeamMember } from "@/api/team";
import { students } from "./students";

const DAY = 24 * 60 * 60 * 1000;

const team: TeamMember[] = [
    {
        id: "1",
        full_name: "Данияр Абенов",
        email: "admin@test.kz",
        role: "org_admin",
        students_count: 0,
        is_active: true,
    },
    {
        id: "2",
        full_name: "Алия Нурланова",
        email: "teacher@test.kz",
        role: "teacher",
        students_count: 6,
        is_active: true,
    },
    {
        id: "7",
        full_name: "Ерлан Касымов",
        email: "e.kasymov@test.kz",
        role: "teacher",
        students_count: 4,
        is_active: true,
    },
];

let invites: SentInvite[] = [
    {
        id: "1",
        full_name: "Дана Омарова",
        email: "d.omarova@test.kz",
        role: "teacher",
        student_id: null,
        status: "pending",
        expires_at: daysFromNow(5),
    },
    {
        id: "2",
        full_name: "Асель Ержанова",
        email: "a.erzhanova@test.kz",
        role: "parent",
        student_id: "4",
        status: "expired",
        expires_at: daysFromNow(-2),
    },
    {
        id: "3",
        full_name: "Гульнара Садыкова",
        email: "parent@test.kz",
        role: "parent",
        student_id: "1",
        status: "accepted",
        expires_at: daysFromNow(-10),
    },
];

function daysFromNow(days: number): string {
    return new Date(Date.now() + days * DAY).toISOString();
}

export const teamHandlers = [
    http.get(`${API_URL}/team`, () => HttpResponse.json(team)),

    http.get(`${API_URL}/invites`, () => HttpResponse.json(invites)),

    http.post(`${API_URL}/invites`, async ({ request }) => {
        const input = (await request.json()) as CreateInviteInput;
        const student = students.find((s) => s.id === input.student_id);
        const expires_at = daysFromNow(7);

        invites = [
            {
                id: crypto.randomUUID(),
                full_name: input.full_name ?? student?.full_name ?? "",
                email: input.email,
                role: input.role,
                student_id: input.student_id ?? null,
                status: "pending",
                expires_at,
            },
            ...invites.filter((i) => i.email !== input.email),
        ];
        return HttpResponse.json({ invite_url: "/invite/demo", expires_at }, { status: 201 });
    }),
];
