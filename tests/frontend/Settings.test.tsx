import { fireEvent, screen, waitFor } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { beforeEach, expect, test, vi } from "vitest";
import { API_URL, getCurrentUser, login } from "@/api/client";
import { updateOrganization } from "@/api/organization";
import { getStudents } from "@/api/students";
import { renderAt, server, startServer } from "./helpers";

startServer();

const sent = vi.fn();
const sentOrganization = vi.fn();

beforeEach(() => {
    sent.mockClear();
    sentOrganization.mockClear();
    server.use(
        http.patch(`${API_URL}/me`, async ({ request }) => {
            sent(await request.clone().json());
        }),
        http.patch(`${API_URL}/organization/settings`, async ({ request }) => {
            sentOrganization(await request.clone().json());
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

test("an administrator saves the profile and the organization with one button", async () => {
    const name = await openSettings("org", "admin@test.kz");
    expect(screen.getByLabelText("Название")).toHaveValue("Bilim");
    expect(screen.getByRole("radio", { name: "Учебный центр" })).toBeChecked();
    expect(screen.getByLabelText("Пауза ученика перед ответом")).toHaveValue(5);

    fireEvent.change(name, { target: { value: "Данияр Абенов" } });
    fireEvent.change(screen.getByLabelText("Название"), { target: { value: " Школа Bilim " } });
    fireEvent.click(screen.getByRole("radio", { name: "Языковая школа" }));
    fireEvent.change(screen.getByLabelText("Пауза ученика перед ответом"), {
        target: { value: "7.5" },
    });
    save();

    await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent("Изменения сохранены")
    );
    expect(sent.mock.calls).toEqual([[{ full_name: "Данияр Абенов", report_language: "ru" }]]);
    expect(sentOrganization.mock.calls).toEqual([
        [{ name: "Школа Bilim", type: "language_school", student_pause_seconds: 7.5 }],
    ]);
    expect(screen.getByRole("complementary")).toHaveTextContent("Школа Bilim");
});

test.each([
    ["Название", " ", "Заполните это поле"],
    ["Название", "а".repeat(101), "Слишком длинное значение"],
    ["Пауза ученика перед ответом", "", "Введите число от 1 до 60"],
    ["Пауза ученика перед ответом", "0", "Введите число от 1 до 60"],
    ["Пауза ученика перед ответом", "61", "Введите число от 1 до 60"],
])("a wrong value of the organization is not sent, %s %#", async (label, value, message) => {
    await openSettings("org", "admin@test.kz");
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
    save();
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByLabelText(label)).toHaveAccessibleDescription(
        expect.stringContaining(message)
    );
    expect(sent).not.toHaveBeenCalled();
    expect(sentOrganization).not.toHaveBeenCalled();
});

test("settings changed on another device are not returned to the old values", async () => {
    await openSettings("org", "admin@test.kz");
    fireEvent.click(screen.getAllByRole("link", { name: "Команда" })[0]);
    await screen.findByRole("heading", { name: "Команда" });
    await updateOrganization({ name: "Bilim", type: "online_school", student_pause_seconds: 10 });
    sentOrganization.mockClear();

    fireEvent.click(screen.getAllByRole("link", { name: "Настройки" })[0]);
    fireEvent.change(await screen.findByLabelText("Название"), { target: { value: "Bilim 2" } });
    const pause = screen.getByLabelText("Пауза ученика перед ответом");
    await waitFor(() => expect(pause).toHaveValue(10));
    expect(screen.getByRole("radio", { name: "Онлайн-школа" })).toBeChecked();
    save();
    await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent("Изменения сохранены")
    );
    expect(sentOrganization.mock.calls).toEqual([
        [{ name: "Bilim 2", type: "online_school", student_pause_seconds: 10 }],
    ]);

    await updateOrganization({ name: "Bilim 3", type: "other", student_pause_seconds: 15 });
    fireEvent(window, new Event("visibilitychange"));
    await waitFor(() => expect(pause).toHaveValue(15));
    expect(screen.getByLabelText("Название")).toHaveValue("Bilim 3");
});

test("a name typed while the settings are being saved is not lost", async () => {
    let answer = () => {};
    const busy = new Promise<void>((resolve) => {
        answer = resolve;
    });
    const name = await openSettings("org", "admin@test.kz");
    server.use(http.patch(`${API_URL}/me`, () => busy));
    fireEvent.change(name, { target: { value: "Данияр" } });
    save();
    await waitFor(() => expect(screen.getByRole("button", { name: "Сохранить" })).toBeDisabled());
    fireEvent.change(name, { target: { value: "Данияр Абенов" } });
    answer();
    await waitFor(() => expect(screen.getByRole("button", { name: "Сохранить" })).toBeEnabled());
    expect(await getCurrentUser()).toMatchObject({ full_name: "Данияр" });
    expect(name).toHaveValue("Данияр Абенов");
});

test("the message about saving disappears when something is changed again", async () => {
    const name = await openSettings("org", "admin@test.kz");
    save();
    await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent("Изменения сохранены")
    );
    fireEvent.change(name, { target: { value: "" } });
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
});

test("when the organization is not saved, the administrator sees an error", async () => {
    server.use(
        http.patch(
            `${API_URL}/organization/settings`,
            () => new HttpResponse(null, { status: 503 })
        )
    );
    await openSettings("org", "admin@test.kz");
    const pause = screen.getByLabelText("Пауза ученика перед ответом");
    fireEvent.change(pause, { target: { value: "9" } });
    save();
    expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(pause).toHaveValue(9);
});

test("an administrator can load the settings again after an error", async () => {
    server.use(
        http.get(
            `${API_URL}/organization/settings`,
            () => new HttpResponse(null, { status: 503 }),
            { once: true }
        )
    );
    await login("admin@test.kz", "12345678");
    renderAt("/org/settings");
    expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось загрузить данные");
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(await screen.findByLabelText("Имя и фамилия")).toBeInTheDocument();
    expect(screen.getByLabelText("Название")).toBeInTheDocument();
});

test("a teacher sees the organization but cannot change it", async () => {
    server.use(
        http.get(`${API_URL}/organization/settings`, () =>
            HttpResponse.json({
                id: "1",
                name: "Bilim",
                type: "online_school",
                student_pause_seconds: 3,
            })
        )
    );
    await openSettings("teacher", "teacher@test.kz");
    for (const [label, value] of [
        ["Название", "Bilim"],
        ["Тип", "Онлайн-школа"],
        ["Пауза ученика перед ответом", "3 секунды"],
    ]) {
        expect(await screen.findByLabelText(label)).toHaveValue(value);
        expect(screen.getByLabelText(label)).toHaveAttribute("readonly");
    }
    save();
    await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent("Изменения сохранены")
    );
    expect(sent).toHaveBeenCalled();
    expect(sentOrganization).not.toHaveBeenCalled();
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
    expect(screen.queryByLabelText("Название")).not.toBeInTheDocument();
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
