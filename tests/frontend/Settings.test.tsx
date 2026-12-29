import { fireEvent, screen, waitFor } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { beforeEach, expect, test, vi } from "vitest";
import { API_URL, getCurrentUser, login } from "@/api/client";
import { getStudents } from "@/api/students";
import { renderAt, server, startServer } from "./helpers";

startServer();

const sent = vi.fn();

beforeEach(() => {
    sent.mockClear();
    server.use(
        http.patch(`${API_URL}/me`, async ({ request }) => {
            sent(await request.clone().json());
        })
    );
});

async function openSettings(role: string, email: string) {
    await login(email, "12345678");
    renderAt(`/${role}/settings`);
    return screen.findByLabelText("Имя и фамилия");
}

function save() {
    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
}

test("the profile shows the name, the email and the language of the reports", async () => {
    expect(await openSettings("teacher", "teacher@test.kz")).toHaveValue("Алия Нурланова");
    expect(screen.getByLabelText("Электронная почта")).toHaveValue("teacher@test.kz");
    expect(screen.getByLabelText("Электронная почта")).toHaveAttribute("readonly");
    expect(screen.getByRole("radio", { name: "Русский" })).toBeChecked();
    expect(screen.getByRole("group", { name: "Язык отчётов" })).toHaveAccessibleDescription(
        "Отчёты придут на этом языке, на каком бы языке ни шёл урок"
    );
});

test("a new name and language are saved and stay after leaving the page", async () => {
    const name = await openSettings("teacher", "teacher@test.kz");
    fireEvent.change(name, { target: { value: "  Алия Серикова " } });
    fireEvent.click(screen.getByRole("radio", { name: "English" }));
    save();

    await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent("Изменения сохранены")
    );
    expect(sent.mock.calls).toEqual([[{ full_name: "Алия Серикова", report_language: "en" }]]);
    expect(await getCurrentUser()).toMatchObject({ report_language: "en" });
    expect(screen.getByRole("complementary")).toHaveTextContent("Алия Серикова");

    fireEvent.click(screen.getAllByRole("link", { name: "Ученики" })[0]);
    await screen.findByRole("heading", { name: "Ученики" });
    fireEvent.click(screen.getAllByRole("link", { name: "Настройки" })[0]);
    expect(await screen.findByLabelText("Имя и фамилия")).toHaveValue("Алия Серикова");
    expect(screen.getByRole("radio", { name: "English" })).toBeChecked();
});

test.each([
    ["   ", "Заполните это поле"],
    ["а".repeat(101), "Слишком длинное значение"],
])("a wrong name is not sent, %#", async (value, message) => {
    const name = await openSettings("org", "admin@test.kz");
    fireEvent.change(name, { target: { value } });
    save();
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(sent).not.toHaveBeenCalled();
});

test("after a server error the typed name is kept and can be saved again", async () => {
    server.use(
        http.patch(`${API_URL}/me`, () => new HttpResponse(null, { status: 503 }), { once: true })
    );
    const name = await openSettings("org", "admin@test.kz");
    fireEvent.change(name, { target: { value: "Данияр Ахметов" } });
    save();
    expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(name).toHaveValue("Данияр Ахметов");

    save();
    await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent("Изменения сохранены")
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("an answer that comes after signing out does not open the cabinet again", async () => {
    let answered = false;
    server.use(
        http.patch(`${API_URL}/me`, async () => {
            await delay(100);
            answered = true;
            return HttpResponse.json({ id: "2", full_name: "Алия Нурланова", role: "teacher" });
        })
    );
    await openSettings("teacher", "teacher@test.kz");
    save();
    fireEvent.click(screen.getByRole("button", { name: "Выйти" }));
    await screen.findByRole("heading", { name: "Вход в кабинет" });
    await waitFor(() => expect(answered).toBe(true));
    await delay(50);
    expect(screen.getByRole("heading", { name: "Вход в кабинет" })).toBeInTheDocument();
});

test("a student under 18 sees only the profile", async () => {
    const students = vi.fn();
    server.use(http.get(`${API_URL}/students`, () => students()));
    await openSettings("student", "student@test.kz");
    await waitFor(() => expect(students).toHaveBeenCalled());
    await delay(50);
    expect(screen.queryByText("Согласия")).not.toBeInTheDocument();
    expect(screen.queryByText("Загрузка…")).not.toBeInTheDocument();
});

test("an adult student can withdraw the consent below the profile", async () => {
    await login("student@test.kz", "12345678");
    const [student] = await getStudents();
    const adult = { ...student, birth_date: "2005-03-01" };
    server.use(http.get(`${API_URL}/students`, () => HttpResponse.json([adult])));
    await openSettings("student", "student@test.kz");
    expect(await screen.findByRole("group", { name: student.full_name })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Отозвать согласие" })).toBeInTheDocument();
});

test("a student sees that the consents are not loaded", async () => {
    server.use(http.get(`${API_URL}/students`, () => new HttpResponse(null, { status: 503 })));
    await openSettings("student", "student@test.kz");
    expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось загрузить данные");
});
