import { http, HttpResponse } from "msw";
import { API_URL } from "@/api/client";
import type { Enrollment, Student } from "@/api/students";
import { consentStatus } from "./consents";
import { subjects } from "./subjects";

type StoredSubject = Omit<Student["subjects"][number], "enrollment_id">;

export type StoredStudent = Omit<Student, "consent_status" | "subjects"> & {
    subjects: StoredSubject[];
};

const english = {
    id: "1",
    name: "Английский язык",
    teaching_language: "en" as const,
    teacher_name: "Алия Нурланова",
};
const math = {
    id: "2",
    name: "Математика",
    teaching_language: "ru" as const,
    teacher_name: "Ерлан Касымов",
};

export const students: StoredStudent[] = [
    {
        id: "1",
        full_name: "Айгерим Садыкова",
        birth_date: "2012-05-14",
        subjects: [english],
        average_index: 66.7,
        red_topics: 1,
        last_lesson_date: "2026-12-14",
    },
    {
        id: "2",
        full_name: "Даурен Ахметов",
        birth_date: "2010-11-02",
        subjects: [english],
        average_index: 37.5,
        red_topics: 2,
        last_lesson_date: "2026-12-08",
    },
    {
        id: "3",
        full_name: "Тимур Садыков",
        birth_date: "2015-02-20",
        subjects: [math],
        average_index: 70,
        red_topics: 1,
        last_lesson_date: "2026-12-15",
    },
    {
        id: "4",
        full_name: "Мадина Ержанова",
        birth_date: "2011-08-30",
        subjects: [english],
        average_index: 50,
        red_topics: 2,
        last_lesson_date: "2026-12-12",
    },
    {
        id: "5",
        full_name: "Арсен Беков",
        birth_date: "2009-06-17",
        subjects: [math, english],
        average_index: 87.5,
        red_topics: 0,
        last_lesson_date: "2026-12-12",
    },
    {
        id: "6",
        full_name: "Самал Тулегенова",
        birth_date: "2013-09-12",
        subjects: [english],
    },
];

// By user id. These users see only the listed records, everybody else sees all students.
export const ownStudents = new Map<string, string[]>([
    ["3", ["1"]],
    ["4", ["1", "3"]],
]);

export const parents = new Set(["4"]);

function userIdOf(request: Request) {
    return request.headers.get("Authorization")?.replace("Bearer mock-", "") ?? "";
}

export function ownStudentsOf(request: Request) {
    return ownStudents.get(userIdOf(request));
}

export function isParent(request: Request) {
    return parents.has(userIdOf(request));
}

export const studentHandlers = [
    http.get(`${API_URL}/students`, ({ request }) => {
        const own = ownStudentsOf(request);
        return HttpResponse.json(
            students
                .filter((student) => !own || own.includes(student.id))
                .map((student) => ({
                    ...student,
                    subjects: student.subjects.map((subject) => ({
                        ...subject,
                        enrollment_id: student.id + "-" + subject.id,
                    })),
                    consent_status: consentStatus(student.id),
                }))
        );
    }),

    http.post<never, { full_name: string; birth_date: string }>(
        `${API_URL}/students`,
        async ({ request }) => {
            const profile = { id: crypto.randomUUID(), ...(await request.json()) };
            students.push({ ...profile, subjects: [] });
            ownStudentsOf(request)?.push(profile.id);
            return HttpResponse.json(profile, { status: 201 });
        }
    ),

    http.post<never, Enrollment>(`${API_URL}/enrollments`, async ({ request }) => {
        const enrollment = await request.json();
        const student = students.find((s) => s.id === enrollment.student_id);
        const subject = subjects.find((s) => s.id === enrollment.subject_id);
        if (!student || !subject) {
            const error = { code: "not_found", message: "", request_id: "mock" };
            return HttpResponse.json({ error }, { status: 404 });
        }
        student.subjects.push({
            id: subject.id,
            name: subject.name,
            teaching_language: enrollment.teaching_language,
        });
        const started_at = new Date().toISOString();
        return HttpResponse.json(
            { id: crypto.randomUUID(), ...enrollment, started_at },
            { status: 201 }
        );
    }),
];
