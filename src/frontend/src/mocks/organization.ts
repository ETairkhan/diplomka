import { http, HttpResponse } from "msw";
import { API_URL } from "@/api/client";
import type { Organization } from "@/api/organization";

export const organization: Organization & { id: string } = {
    id: "1",
    name: "Bilim",
    type: "tutoring_center",
    student_pause_seconds: 5,
};

export const organizationHandlers = [
    http.get(`${API_URL}/organization/settings`, () => HttpResponse.json(organization)),

    http.patch<never, Partial<Organization>>(
        `${API_URL}/organization/settings`,
        async ({ request }) => HttpResponse.json(Object.assign(organization, await request.json()))
    ),
];
