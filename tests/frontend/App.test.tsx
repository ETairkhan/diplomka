import { fireEvent, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, test } from "vitest";
import { API_URL, createInvite, login, logout } from "@/api/client";
import { renderAt, server, signIn, startServer } from "./helpers";

startServer();

test("guest is sent from a cabinet to the login page", async () => {
    renderAt("/teacher");
    expect(await screen.findByRole("heading", { name: "Вход в кабинет" })).toBeInTheDocument();
});

test("after sign in the teacher opens the first section of the cabinet", async () => {
    renderAt("/");
    await signIn("teacher@test.kz", "12345678");
    expect(await screen.findByRole("heading", { name: "Ученики" })).toBeInTheDocument();
    expect(screen.getByText("Кабинет преподавателя")).toBeInTheDocument();
});

test("empty login form marks both fields", async () => {
    renderAt("/login");
    fireEvent.click(await screen.findByRole("button", { name: "Войти" }));
    expect(await screen.findByText("Проверьте адрес почты")).toBeInTheDocument();
    expect(screen.getByText("Заполните это поле")).toBeInTheDocument();
    expect(screen.getByLabelText("Электронная почта")).toHaveAttribute("aria-invalid", "true");
});

test("wrong password shows an error", async () => {
    renderAt("/login");
    await signIn("teacher@test.kz", "wrong");
    expect(await screen.findByRole("alert")).toHaveTextContent("Неверная почта или пароль");
});

async function registerOrg(email: string) {
    fireEvent.change(await screen.findByLabelText("Название организации"), {
        target: { value: "Школа Сабак" },
    });
    fireEvent.change(screen.getByLabelText("Ваше имя и фамилия"), {
        target: { value: "Марат Ахметов" },
    });
    fireEvent.change(screen.getByLabelText("Электронная почта"), {
        target: { value: email },
    });
    fireEvent.change(screen.getByLabelText("Пароль"), {
        target: { value: "parol2024" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Создать организацию" }));
}

test("a new organization opens the admin cabinet", async () => {
    renderAt("/register");
    await registerOrg("owner@bilim.kz");
    expect(await screen.findByText("Кабинет организации")).toBeInTheDocument();
    expect(await screen.findByText("Школа Сабак")).toBeInTheDocument();
    expect(screen.getByText("Марат Ахметов")).toBeInTheDocument();
});

test("a registered email cannot be used again", async () => {
    renderAt("/register");
    await registerOrg("teacher@test.kz");
    expect(await screen.findByRole("alert")).toHaveTextContent("Эта почта уже зарегистрирована");
});

test("an invited parent sets a password and is asked for the consent", async () => {
    renderAt("/invite/demo");
    expect(await screen.findByText(/приглашает вас как родителя/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Придумайте пароль"), {
        target: { value: "novyi2024" },
    });
    fireEvent.click(screen.getByLabelText("English"));
    fireEvent.click(screen.getByRole("button", { name: "Продолжить" }));
    expect(
        await screen.findByRole("heading", { name: "Согласие на обработку записей уроков" })
    ).toBeInTheDocument();
});

test.each([
    [409, "Эта почта уже зарегистрирована"],
    [410, "Ссылка-приглашение недействительна или устарела"],
    [503, "Ошибка сервера"],
])("a refused invitation explains the reason, status %i", async (status, message) => {
    server.use(
        http.post(`${API_URL}/invites/:token/accept`, () => new HttpResponse(null, { status }))
    );
    renderAt("/invite/demo");
    fireEvent.change(await screen.findByLabelText("Придумайте пароль"), {
        target: { value: "novyi2024" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Продолжить" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
});

test("a teacher who opens an invitation again goes to the cabinet", async () => {
    await login("teacher@test.kz", "12345678");
    renderAt("/invite/demo");
    expect(await screen.findByText("Кабинет преподавателя")).toBeInTheDocument();
});

test.each([
    ["teacher", /приглашает вас как преподавателя/, "Кабинет преподавателя"],
    ["student", /приглашает вас как ученика/, "Кабинет ученика"],
    ["parent", /как родителя\. Ученик: Айгерим Садыкова/, "Кабинет родителя"],
] as const)("a new invitation is for the invited %s", async (role, text, cabinet) => {
    await login("admin@test.kz", "12345678");
    const email = `invited.${role}@test.kz`;
    const student_id = role === "teacher" ? undefined : "1";
    const { invite_url } = await createInvite({
        role,
        email,
        full_name: "Сауле Ибраева",
        student_id,
    });
    await logout();

    renderAt(invite_url);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByLabelText("Электронная почта")).toHaveValue(email);
    fireEvent.change(screen.getByLabelText("Придумайте пароль"), {
        target: { value: "novyi2024" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Продолжить" }));
    expect(await screen.findByText(cabinet)).toBeInTheDocument();
});

test.each(["abc", "123"])("an unknown invite link shows an error, %s", async (token) => {
    renderAt("/invite/" + token);
    const title = await screen.findByRole("heading", {
        name: "Ссылка-приглашение недействительна или устарела",
    });
    expect(screen.getByRole("alert")).toContainElement(title);
});

test("parent with a saved session cannot open the teacher cabinet", async () => {
    await login("parent@test.kz", "12345678");
    renderAt("/teacher");
    expect(await screen.findByText("Кабинет родителя")).toBeInTheDocument();
});

test("logout returns to the login page", async () => {
    await login("teacher@test.kz", "12345678");
    renderAt("/teacher");
    fireEvent.click(await screen.findByRole("button", { name: "Выйти" }));
    expect(await screen.findByRole("heading", { name: "Вход в кабинет" })).toBeInTheDocument();
});

test("the phone menu signs out too", async () => {
    await login("teacher@test.kz", "12345678");
    renderAt("/teacher");
    const header = await screen.findByRole("banner");
    fireEvent.click(within(header).getByRole("button", { name: "Меню" }));
    fireEvent.click(within(header).getByRole("button", { name: "Выйти" }));
    expect(await screen.findByRole("heading", { name: "Вход в кабинет" })).toBeInTheDocument();
});

test("if logout fails the user stays signed in and sees an error", async () => {
    server.use(http.post(`${API_URL}/auth/logout`, () => new HttpResponse(null, { status: 503 })));
    await login("teacher@test.kz", "12345678");
    renderAt("/teacher");
    fireEvent.click(await screen.findByRole("button", { name: "Выйти" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось выйти");
    expect(screen.getByText("Кабинет преподавателя")).toBeInTheDocument();
});
