import { http, HttpResponse } from "msw";
import { API_URL } from "@/api/client";

const created_at = "2026-12-01T09:00:00Z";

export const subjects = [
    { id: "1", organization_id: "1", name: "Английский язык", created_at },
    { id: "2", organization_id: "1", name: "Математика", created_at },
];

export const subjectHandlers = [http.get(`${API_URL}/subjects`, () => HttpResponse.json(subjects))];
