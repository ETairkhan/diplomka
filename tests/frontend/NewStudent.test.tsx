import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { beforeEach, expect, test } from "vitest";
import { API_URL, login } from "@/api/client";
import { renderAt, server, startServer } from "./helpers";

startServer();
beforeEach(() => login("admin@test.kz", "12345678"));

async function openForm() {
    renderAt("/org/students");
    fireEvent.click(await screen.findByRole("button", { name: "Добавить ученика" }));
    const form = within(await screen.findByRole("dialog"));
    await form.findByRole("option", { name: "Ерлан Касымов" });
    await form.findByRole("option", { name: "Математика" });
    return form;
}

type Form = Awaited<ReturnType<typeof openForm>>;

function fill(form: Form, values: Record<string, string>) {
    for (const [label, value] of Object.entries(values)) {
        fireEvent.change(form.getByLabelText(label), { target: { value } });
    }
}

const child = {
    "Имя и фамилия ученика": "Алихан Серик",
    "Дата рождения": "2014-04-10",
    "Электронная почта ученика": "alikhan@test.kz",
    Преподаватель: "7",
    Предмет: "2",
    "Имя и фамилия родителя": "Жанар Серик",
    "Электронная почта родителя": "zhanar@test.kz",
};

function send(form: Form) {
    fireEvent.click(form.getByRole("button", { name: "Создать приглашения" }));
}

// Remembers what was sent to the server, the answers still come from the mocks.
function record(path: string) {
    const sent: unknown[] = [];
    server.use(
        http.post(API_URL + path, async ({ request }) => {
            sent.push(await request.clone().json());
        })
    );
    return sent;
}

test("an empty form shows what to fill in", async () => {
    const form = await openForm();
    send(form);
    expect(await form.findByText("Проверьте дату рождения")).toBeInTheDocument();
    expect(form.getAllByText("Проверьте адрес почты")).toHaveLength(2);
    expect(form.getAllByText("Заполните это поле")).toHaveLength(4);
    expect(form.getByLabelText("Электронная почта родителя")).toHaveAttribute(
        "aria-invalid",
        "true"
    );
});

test("a new student gets a teacher, a subject and two invitations", async () => {
    const students = record("/students");
    const enrollments = record("/enrollments");
    const invites = record("/invites");
    const form = await openForm();
    fill(form, child);
    fireEvent.click(form.getByLabelText("Русский"));
    send(form);

    expect(await screen.findByLabelText("Ссылка для ученика: alikhan@test.kz")).toHaveDisplayValue(
        /^http:\/\/localhost:3000\/invite\/./
    );
    expect(screen.getByLabelText("Ссылка для родителя: zhanar@test.kz")).toBeInTheDocument();
    expect(students).toEqual([{ full_name: "Алихан Серик", birth_date: "2014-04-10" }]);
    const student_id = expect.any(String);
    expect(enrollments).toEqual([
        { student_id, teacher_id: "7", subject_id: "2", teaching_language: "ru" },
    ]);
    expect(invites).toEqual([
        { role: "student", email: "alikhan@test.kz", student_id },
        { role: "parent", email: "zhanar@test.kz", full_name: "Жанар Серик", student_id },
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Закрыть" }));
    const row = await screen.findByRole("row", { name: /Алихан Серик/ });
    expect(row).toHaveTextContent("Математика");
    expect(row).toHaveTextContent("Нет согласия");
});

test("a parent is not needed from the age of 18", async () => {
    const invites = record("/invites");
    const form = await openForm();
    fill(form, { ...child, "Электронная почта родителя": "wrong" });
    expect(form.getByText(/родитель даст согласие/)).toBeInTheDocument();
    fill(form, { "Дата рождения": "2004-04-10" });
    expect(form.queryByLabelText("Электронная почта родителя")).not.toBeInTheDocument();
    expect(form.getByText(/ученик даст согласие/)).toBeInTheDocument();
    send(form);
    expect(await screen.findByLabelText(/Ссылка для ученика/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Ссылка для родителя/)).not.toBeInTheDocument();
    expect(invites).toHaveLength(1);
});

test.each(["0014-04-10", "2100-01-01"])("the birth date %s is refused", async (date) => {
    const form = await openForm();
    fill(form, { ...child, "Дата рождения": date });
    send(form);
    expect(await form.findByText("Проверьте дату рождения")).toBeInTheDocument();
});

test("the parent needs another email", async () => {
    const form = await openForm();
    fill(form, { ...child, "Электронная почта родителя": "Alikhan@test.kz" });
    send(form);
    expect(await form.findByText(/должна отличаться/)).toBeInTheDocument();
});

test("a repeated attempt does not add the student twice", async () => {
    const students = record("/students");
    const enrollments = record("/enrollments");
    server.use(
        http.post(`${API_URL}/invites`, () => new HttpResponse(null, { status: 503 }), {
            once: true,
        })
    );
    const form = await openForm();
    fill(form, child);
    send(form);
    expect(await form.findByRole("alert")).toHaveTextContent("Ученик добавлен");
    expect(form.getByLabelText("Имя и фамилия ученика")).toBeDisabled();
    expect(form.getByLabelText("Электронная почта ученика")).toBeEnabled();

    send(form);
    expect(await screen.findByLabelText(/Ссылка для родителя/)).toBeInTheDocument();
    expect(students).toHaveLength(1);
    expect(enrollments).toHaveLength(1);
});

test("if the student is not saved the form stays open", async () => {
    server.use(http.post(`${API_URL}/students`, () => new HttpResponse(null, { status: 503 })));
    const form = await openForm();
    fill(form, child);
    send(form);
    expect(await form.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    expect(form.getByLabelText("Имя и фамилия ученика")).toHaveValue("Алихан Серик");
});

test("without teachers and subjects the form says where to add them", async () => {
    server.use(
        http.get(`${API_URL}/team`, () => HttpResponse.json([])),
        http.get(`${API_URL}/subjects`, () => HttpResponse.json([]))
    );
    renderAt("/org/students");
    fireEvent.click(await screen.findByRole("button", { name: "Добавить ученика" }));
    expect(await screen.findByText(/пригласите преподавателя/)).toBeInTheDocument();
    expect(await screen.findByText(/добавьте предмет/)).toBeInTheDocument();
});

test("after the window is closed the focus returns to the button", async () => {
    const form = await openForm();
    fireEvent.click(form.getByRole("button", { name: "Отмена" }));
    await waitFor(() =>
        expect(screen.getByRole("button", { name: "Добавить ученика" })).toHaveFocus()
    );
});

test("the window stays open while the student is being saved", async () => {
    server.use(
        http.post(`${API_URL}/enrollments`, async () => {
            await delay(100);
            return new HttpResponse(null, { status: 503 });
        })
    );
    const form = await openForm();
    fill(form, child);
    send(form);
    await waitFor(() => expect(form.getByRole("button", { name: "Отмена" })).toBeDisabled());
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(await form.findByRole("alert")).toHaveTextContent("Не закрывайте окно");
    expect(form.getByLabelText("Преподаватель")).toBeEnabled();
});

test("data refused by the server has to be corrected", async () => {
    server.use(http.post(`${API_URL}/invites`, () => new HttpResponse(null, { status: 400 })));
    const form = await openForm();
    fill(form, child);
    send(form);
    expect(await form.findByRole("alert")).toHaveTextContent("Сервер не принял данные");
});

test("a name longer than 100 letters is refused", async () => {
    const form = await openForm();
    fill(form, { ...child, "Имя и фамилия ученика": "а".repeat(101) });
    send(form);
    expect(await form.findByText("Слишком длинное значение")).toBeInTheDocument();
});

test.each([["Электронная почта ученика"], ["Электронная почта родителя"]])(
    "an account cannot be invited again: %s",
    async (label) => {
        const students = record("/students");
        const form = await openForm();
        fill(form, { ...child, [label]: "Parent@test.kz" });
        send(form);
        expect(await form.findByText(/уже есть аккаунт/)).toBeInTheDocument();
        expect(form.getByLabelText(label)).toHaveFocus();
        expect(students).toHaveLength(0);
    }
);
