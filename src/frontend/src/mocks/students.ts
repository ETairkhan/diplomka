import { http, HttpResponse } from "msw";
import { API_URL } from "@/api/client";
import type { Student } from "@/api/students";

export const students: Student[] = [
    { id: "1", full_name: "Айгерим Садыкова" },
    { id: "2", full_name: "Даурен Ахметов" },
    { id: "3", full_name: "Тимур Садыков" },
    { id: "4", full_name: "Мадина Ержанова" },
    { id: "5", full_name: "Арсен Беков" },
    { id: "6", full_name: "Самал Тулегенова" },
];

export const studentHandlers = [http.get(`${API_URL}/students`, () => HttpResponse.json(students))];
