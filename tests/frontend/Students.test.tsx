import { fireEvent, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, test } from "vitest";
import { API_URL, login } from "@/api/client";
import { renderAt, server, startServer } from "./helpers";

startServer();

const samal = {
    id: "6",
    full_name: "Самал Тулегенова",
    birth_date: "2013-09-12",
    subjects: [],
    consent_status: { processing: "missing", training: "missing" },
};

async function openAsTeacher() {
    await login("teacher@test.kz", "12345678");
    renderAt("/teacher/students");
}

test("the teacher sees the progress of every student", async () => {
    await openAsTeacher();
    const row = await screen.findByRole("row", { name: /Айгерим Садыкова/ });
    const cells = within(row).getAllByRole("cell");
    expect(cells[0]).toHaveTextContent("Английский язык");
    expect(cells[1]).toHaveTextContent("en");
    expect(cells[2]).toHaveTextContent("67 %");
    expect(cells[3]).toHaveTextContent("1");
    expect(cells[4]).toHaveTextContent("14 декабря");
    expect(cells[5]).toHaveTextContent("Получено");
    expect(screen.getByText("6 учеников · Английский язык, Математика")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Добавить ученика" })).not.toBeInTheDocument();
});

test("a student without lessons has dashes instead of numbers", async () => {
    await openAsTeacher();
    const row = await screen.findByRole("row", { name: /Самал Тулегенова/ });
    expect(within(row).getAllByText("—")).toHaveLength(3);
    expect(row).toHaveTextContent("Нет согласия");
});

test.each([
    [49, "49 %", "text-status-red-text"],
    [50, "50 %", "text-status-yellow-text"],
    [79.9, "79 %", "text-status-yellow-text"],
    [80, "80 %", "text-status-green-text"],
])("the index %d is shown as %s", async (average_index, text, color) => {
    server.use(
        http.get(`${API_URL}/students`, () => HttpResponse.json([{ ...samal, average_index }]))
    );
    await openAsTeacher();
    const row = await screen.findByRole("row", { name: /Самал Тулегенова/ });
    const index = within(row).getAllByRole("cell")[2];
    expect(within(index).getByText(text)).toHaveClass(color);
});

test("unknown red topics are not shown as zero", async () => {
    const student = { ...samal, last_lesson_date: "2026-12-14" };
    server.use(http.get(`${API_URL}/students`, () => HttpResponse.json([student])));
    await openAsTeacher();
    expect(await screen.findByText("Красных тем: —")).toBeInTheDocument();
});

test("a teacher without students is told who adds them", async () => {
    server.use(http.get(`${API_URL}/students`, () => HttpResponse.json([])));
    await openAsTeacher();
    expect(await screen.findByText("Пока нет учеников")).toBeInTheDocument();
    expect(screen.getByText(/добавляет администратор/)).toBeInTheDocument();
});

test("if the students do not load the teacher can try again", async () => {
    server.use(
        http.get(`${API_URL}/students`, () => new HttpResponse(null, { status: 503 }), {
            once: true,
        })
    );
    await openAsTeacher();
    fireEvent.click(await screen.findByRole("button", { name: "Повторить" }));
    expect(await screen.findByRole("row", { name: /Айгерим Садыкова/ })).toBeInTheDocument();
});
