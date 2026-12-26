import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { onlineManager } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { expect, test } from "vitest";
import { API_URL, login } from "@/api/client";
import { renderAt, server, startServer } from "./helpers";

startServer();

const created_at = "2026-12-20T09:00:00Z";

function answer(path: string, body: unknown[]) {
    server.use(http.get(API_URL + path, () => HttpResponse.json(body)));
}

async function openAsTeacher(path = "/teacher/subjects") {
    await login("teacher@test.kz", "12345678");
    renderAt(path);
}

async function openForm() {
    await login("admin@test.kz", "12345678");
    renderAt("/org/subjects");
    fireEvent.click(await screen.findByRole("button", { name: "Новый предмет" }));
    return within(await screen.findByRole("dialog"));
}

function save(form: Awaited<ReturnType<typeof openForm>>, name: string) {
    fireEvent.change(form.getByLabelText("Название предмета"), { target: { value: name } });
    fireEvent.click(form.getByRole("button", { name: "Создать предмет" }));
}

test("the first subject is open and every subject shows its files and topics", async () => {
    await openAsTeacher();
    const english = await screen.findByRole("link", { name: /Английский язык/ });
    expect(english).toHaveAttribute("aria-current", "page");
    await waitFor(() => expect(english).toHaveTextContent("3 файла · 14 тем"));
    const math = screen.getByRole("link", { name: /Математика/ });
    expect(math).not.toHaveAttribute("aria-current");
    await waitFor(() => expect(math).toHaveTextContent("2 файла · 9 тем"));
});

test("a file has a type, a size, a date and the state of its topics", async () => {
    await openAsTeacher();
    const row = await screen.findByRole("row", { name: /Unit 5 — Travel.pdf/ });
    const cells = within(row).getAllByRole("cell");
    expect(cells[1]).toHaveTextContent("PDF");
    expect(cells[2]).toHaveTextContent("4,2 МБ");
    expect(cells[3]).toHaveTextContent("2 декабря");
    expect(cells[4]).toHaveTextContent("8 тем подтверждено");
    const fresh = within(screen.getByRole("row", { name: /Unit 6 — Food.docx/ }));
    expect(fresh.getAllByRole("cell")[3]).toHaveTextContent("Сегодня");
    expect(fresh.getAllByRole("cell")[4]).toHaveTextContent("3 новые темы ждут");
});

test("another subject opens its own files", async () => {
    await openAsTeacher();
    fireEvent.click(await screen.findByRole("link", { name: /Математика/ }));
    expect(
        await screen.findByRole("heading", { name: "Материалы: Математика" })
    ).toBeInTheDocument();
    expect(await screen.findByRole("row", { name: /Алгебра/ })).toBeInTheDocument();
    expect(screen.queryByRole("row", { name: /Unit 5/ })).not.toBeInTheDocument();
});

test("the address keeps the open subject", async () => {
    await openAsTeacher("/teacher/subjects/2");
    expect(
        await screen.findByRole("heading", { name: "Материалы: Математика" })
    ).toBeInTheDocument();
});

test.each([
    ["processing", "Извлекаем текст и темы…"],
    ["uploaded", "Извлекаем текст и темы…"],
    ["failed", "Не удалось обработать"],
    ["ready", "Тем не найдено"],
])("a file with the status %s says «%s»", async (status, text) => {
    answer("/subjects/1/materials", [
        { id: "9", subject_id: "1", file_name: "notes.txt", size_bytes: 2048, status, created_at },
    ]);
    await openAsTeacher();
    const row = await screen.findByRole("row", { name: /notes.txt/ });
    expect(within(row).getAllByRole("cell")[4]).toHaveTextContent(text);
});

test("replaced files are not in the list", async () => {
    const file = { subject_id: "1", size_bytes: 2048, created_at };
    answer("/subjects/1/materials", [
        { ...file, id: "9", file_name: "new.pdf", status: "ready" },
        { ...file, id: "8", file_name: "old.pdf", status: "replaced" },
    ]);
    await openAsTeacher();
    expect(await screen.findByRole("row", { name: /new.pdf/ })).toBeInTheDocument();
    expect(screen.queryByText("old.pdf")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Английский язык/ })).toHaveTextContent("1 файл ·");
});

test("a subject without files says so", async () => {
    answer("/subjects/1/materials", []);
    await openAsTeacher();
    expect(await screen.findByText("Пока нет файлов")).toBeInTheDocument();
});

test("if the files do not load the teacher can try again", async () => {
    server.use(
        http.get(`${API_URL}/subjects/1/materials`, () => new HttpResponse(null, { status: 503 }), {
            once: true,
        })
    );
    await openAsTeacher();
    fireEvent.click(await screen.findByRole("button", { name: "Повторить" }));
    expect(await screen.findByRole("row", { name: /Unit 5/ })).toBeInTheDocument();
});

test("a teacher without subjects is told who adds them", async () => {
    answer("/subjects", []);
    await openAsTeacher();
    expect(await screen.findByText("Пока нет предметов")).toBeInTheDocument();
    expect(screen.getByText(/добавляет администратор/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Новый предмет" })).not.toBeInTheDocument();
});

test("a new subject opens right after it is created", async () => {
    const form = await openForm();
    save(form, "  Физика ");
    expect(await screen.findByRole("heading", { name: "Материалы: Физика" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Физика/ })).toHaveAttribute("aria-current", "page");
    expect(await screen.findByText("Пока нет файлов")).toBeInTheDocument();
});

test("a subject needs a name that is not taken", async () => {
    const form = await openForm();
    save(form, "   ");
    expect(await form.findByText("Заполните это поле")).toBeInTheDocument();
    save(form, "Математика");
    expect(await form.findByText("Такой предмет уже есть")).toBeInTheDocument();
    const name = form.getByLabelText("Название предмета");
    expect(name).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(name, { target: { value: "Математика, 8 класс" } });
    await waitFor(() => expect(name).toHaveAttribute("aria-invalid", "false"));
});

test("if a subject is not saved the form stays open", async () => {
    server.use(http.post(`${API_URL}/subjects`, () => new HttpResponse(null, { status: 503 })));
    const form = await openForm();
    save(form, "Химия");
    expect(await form.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    expect(form.getByLabelText("Название предмета")).toHaveValue("Химия");
});

test("without a connection the form shows an error", async () => {
    server.use(http.post(`${API_URL}/subjects`, () => HttpResponse.error()));
    const form = await openForm();
    onlineManager.setOnline(false);
    try {
        save(form, "Химия");
        expect(await form.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    } finally {
        onlineManager.setOnline(true);
    }
});
