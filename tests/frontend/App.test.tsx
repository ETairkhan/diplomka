import { fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";
import { API_URL, login } from "@/api/client";
import App from "@/App";
import { handlers } from "@/mocks/handlers";

const server = setupServer(...handlers);

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
    server.resetHandlers();
    sessionStorage.clear();
});
afterAll(() => server.close());

function renderAt(path: string) {
    render(
        <MemoryRouter initialEntries={[path]}>
            <App />
        </MemoryRouter>
    );
}

async function signIn(email: string, password: string) {
    fireEvent.change(await screen.findByLabelText("Электронная почта"), {
        target: { value: email },
    });
    fireEvent.change(screen.getByLabelText("Пароль"), {
        target: { value: password },
    });
    fireEvent.click(screen.getByRole("button", { name: "Войти" }));
}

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
