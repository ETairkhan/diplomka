import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, test } from "vitest";
import { API_URL, login } from "@/api/client";
import { renderAt, server, signIn, startServer } from "./helpers";

startServer();
beforeEach(() => login("admin@test.kz", "12345678"));

test("the team list shows the admin and teachers, but not students", async () => {
    renderAt("/org/team");
    const row = await screen.findByRole("row", { name: /Ерлан Касымов/ });
    expect(row).toHaveTextContent("Преподаватель");
    expect(row).toHaveTextContent("Активен");
    expect(screen.getByRole("row", { name: /Данияр Абенов \(вы\)/ })).toHaveTextContent(
        "Администратор"
    );
    expect(screen.queryByText("Айгерим Садыкова")).not.toBeInTheDocument();
});

test("a teacher whose account is off is marked in the list", async () => {
    server.use(
        http.get(`${API_URL}/team`, () =>
            HttpResponse.json([
                {
                    id: "7",
                    full_name: "Ерлан Касымов",
                    email: "e.kasymov@test.kz",
                    role: "teacher",
                    status: "inactive",
                },
            ])
        )
    );
    renderAt("/org/team");
    expect(await screen.findByRole("row", { name: /Ерлан Касымов/ })).toHaveTextContent("Отключён");
});

test("if the team does not load the admin can try again", async () => {
    server.use(
        http.get(`${API_URL}/team`, () => new HttpResponse(null, { status: 503 }), {
            once: true,
        })
    );
    renderAt("/org/team");
    fireEvent.click(await screen.findByRole("button", { name: "Повторить" }));
    expect(await screen.findByRole("row", { name: /Ерлан Касымов/ })).toBeInTheDocument();
});

test("sent invitations show their status", async () => {
    renderAt("/org/team");
    const pending = await screen.findByRole("row", { name: /Дана Омарова/ });
    expect(within(pending).getByText("Отправлено")).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /Асель Ержанова/ })).toHaveTextContent("Истекло");
    expect(screen.getByRole("row", { name: /Гульнара Садыкова/ })).toHaveTextContent("Принято");
});

test("an organization without invitations sees a hint", async () => {
    server.use(http.get(`${API_URL}/invites`, () => HttpResponse.json([])));
    renderAt("/org/team");
    expect(await screen.findByText(/Приглашений пока нет/)).toBeInTheDocument();
});

async function openForm() {
    renderAt("/org/team");
    fireEvent.click(await screen.findByRole("button", { name: "Пригласить" }));
    return within(await screen.findByRole("dialog"));
}

test("an empty form shows what to fill in", async () => {
    const form = await openForm();
    fireEvent.click(form.getByRole("button", { name: "Создать приглашение" }));
    expect(await form.findByText("Проверьте адрес почты")).toBeInTheDocument();
    expect(form.getByText("Заполните это поле")).toBeInTheDocument();
});

test("after the form is closed the focus returns to the button", async () => {
    const form = await openForm();
    fireEvent.click(form.getByRole("button", { name: "Отмена" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Пригласить" })).toHaveFocus());
});

test("a new invitation gives a link and appears in the list", async () => {
    const form = await openForm();
    fireEvent.change(form.getByLabelText("Электронная почта"), {
        target: { value: "new.teacher@test.kz" },
    });
    fireEvent.change(form.getByLabelText("Имя и фамилия"), {
        target: { value: "Сауле Ибраева" },
    });
    fireEvent.click(form.getByRole("button", { name: "Создать приглашение" }));

    expect(await screen.findByLabelText("Ссылка-приглашение")).toHaveDisplayValue(
        /^http:\/\/localhost:3000\/invite\/./
    );
    fireEvent.click(screen.getByRole("button", { name: "Закрыть" }));
    expect(await screen.findByRole("row", { name: /Сауле Ибраева/ })).toHaveTextContent(
        "Отправлено"
    );
});

test("an invitation for a parent needs a student", async () => {
    let sent;
    server.use(
        http.post(`${API_URL}/invites`, async ({ request }) => {
            sent = await request.json();
            return HttpResponse.json(
                { invite_url: "/invite/abc", expires_at: "2027-01-01T10:00:00Z" },
                { status: 201 }
            );
        })
    );
    const form = await openForm();
    fireEvent.change(form.getByLabelText("Роль"), {
        target: { value: "parent" },
    });
    fireEvent.change(form.getByLabelText("Электронная почта"), {
        target: { value: "mama@test.kz" },
    });
    fireEvent.change(form.getByLabelText("Имя и фамилия"), {
        target: { value: "Жанар Бекова" },
    });
    await form.findByRole("option", { name: "Арсен Беков" });
    fireEvent.click(form.getByRole("button", { name: "Создать приглашение" }));
    expect(await form.findByText("Выберите ученика")).toBeInTheDocument();

    fireEvent.change(form.getByLabelText("Ученик"), { target: { value: "5" } });
    fireEvent.click(form.getByRole("button", { name: "Создать приглашение" }));
    expect(await screen.findByLabelText("Ссылка-приглашение")).toBeInTheDocument();
    expect(sent).toEqual({
        role: "parent",
        email: "mama@test.kz",
        full_name: "Жанар Бекова",
        student_id: "5",
    });
});

test("an expired invitation gets a new link", async () => {
    renderAt("/org/team");
    const row = await screen.findByRole("row", { name: /Асель Ержанова/ });
    fireEvent.click(within(row).getByRole("button", { name: "Новая ссылка" }));
    expect(await screen.findByLabelText("Ссылка-приглашение")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Закрыть" }));
    expect(await screen.findByRole("row", { name: /Асель Ержанова/ })).toHaveTextContent(
        "Отправлено"
    );
});

test("a student who already has an account is not invited again", async () => {
    server.use(http.post(`${API_URL}/invites`, () => new HttpResponse(null, { status: 400 })));
    const form = await openForm();
    fireEvent.change(form.getByLabelText("Роль"), {
        target: { value: "student" },
    });
    fireEvent.change(form.getByLabelText("Электронная почта"), {
        target: { value: "student@test.kz" },
    });
    await form.findByRole("option", { name: "Айгерим Садыкова" });
    fireEvent.change(form.getByLabelText("Ученик"), { target: { value: "1" } });
    fireEvent.click(form.getByRole("button", { name: "Создать приглашение" }));
    expect(await form.findByRole("alert")).toHaveTextContent("уже есть аккаунт");
});

test("an invitation accepted in the meantime does not get a new link", async () => {
    renderAt("/org/team");
    const row = await screen.findByRole("row", { name: /Дана Омарова/ });
    server.use(
        http.post(`${API_URL}/invites/:id/resend`, () => new HttpResponse(null, { status: 409 })),
        http.get(`${API_URL}/invites`, () =>
            HttpResponse.json([
                {
                    id: "1",
                    full_name: "Дана Омарова",
                    email: "d.omarova@test.kz",
                    role: "teacher",
                    status: "accepted",
                    expires_at: "2027-01-01T10:00:00Z",
                },
            ])
        )
    );
    fireEvent.click(within(row).getByRole("button", { name: "Новая ссылка" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("уже приняли");
    await waitFor(() =>
        expect(screen.getByRole("row", { name: /Дана Омарова/ })).toHaveTextContent("Принято")
    );
});

test("if a new link is not created the admin sees an error", async () => {
    server.use(
        http.post(`${API_URL}/invites/:id/resend`, () => new HttpResponse(null, { status: 503 }))
    );
    renderAt("/org/team");
    const row = await screen.findByRole("row", { name: /Дана Омарова/ });
    fireEvent.click(within(row).getByRole("button", { name: "Новая ссылка" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("if the browser cannot copy the link the admin is told to copy it by hand", async () => {
    renderAt("/org/team");
    const row = await screen.findByRole("row", { name: /Асель Ержанова/ });
    fireEvent.click(within(row).getByRole("button", { name: "Новая ссылка" }));
    fireEvent.click(await screen.findByRole("button", { name: "Скопировать" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("скопируйте её вручную");
});

test("after logout the next user does not see the previous team", async () => {
    renderAt("/org/team");
    await screen.findByRole("row", { name: /Ерлан Касымов/ });
    fireEvent.click(screen.getByRole("button", { name: "Выйти" }));

    server.use(http.get(`${API_URL}/team`, () => new HttpResponse(null, { status: 503 })));
    await signIn("admin@test.kz", "12345678");
    await screen.findByRole("heading", { name: "Ученики" });
    fireEvent.click((await screen.findAllByRole("link", { name: "Команда" }))[0]);
    expect(await screen.findByRole("button", { name: "Повторить" })).toBeInTheDocument();
    expect(screen.queryByText("Ерлан Касымов")).not.toBeInTheDocument();
});
