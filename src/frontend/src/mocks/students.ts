import { http, HttpResponse } from "msw";
import { API_URL } from "@/api/client";
import { consentStatus } from "./consents";

const english = { id: "1", name: "Английский язык", teaching_language: "en" };
const math = { id: "2", name: "Математика", teaching_language: "ru" };

export const students = [
    {
        id: "1",
        full_name: "Айгерим Садыкова",
        birth_date: "2012-05-14",
        subjects: [english],
        average_index: 67,
        red_topics: 1,
        last_lesson_date: "2026-12-14",
    },
    {
        id: "2",
        full_name: "Даурен Ахметов",
        birth_date: "2010-11-02",
        subjects: [english],
        average_index: 46,
        red_topics: 3,
        last_lesson_date: "2026-12-15",
    },
    {
        id: "3",
        full_name: "Тимур Садыков",
        birth_date: "2015-02-20",
        subjects: [math],
        average_index: 72,
        red_topics: 1,
        last_lesson_date: "2026-12-15",
    },
    {
        id: "4",
        full_name: "Мадина Ержанова",
        birth_date: "2011-08-30",
        subjects: [english],
        average_index: 63,
        red_topics: 2,
        last_lesson_date: "2026-12-12",
    },
    {
        id: "5",
        full_name: "Арсен Беков",
        birth_date: "2009-06-17",
        subjects: [math, english],
        average_index: 88,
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

// By user id. Parents and students get only these records, other roles get everyone.
export const ownStudents = new Map([
    ["3", ["1"]],
    ["4", ["1", "3"]],
]);

export const studentHandlers = [
    http.get(`${API_URL}/students`, ({ request }) => {
        const userId = request.headers.get("Authorization")?.replace("Bearer mock-", "") ?? "";
        const own = ownStudents.get(userId);
        return HttpResponse.json(
            students
                .filter((student) => !own || own.includes(student.id))
                .map((student) => ({ ...student, consent_status: consentStatus(student.id) }))
        );
    }),
];
