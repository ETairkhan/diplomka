import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { beforeEach, expect, test } from "vitest";
import { API_URL, login } from "@/api/client";
import { renderAt, server, startServer } from "./helpers";

startServer();

type Topic = {
    id: string;
    name: string;
    description?: string;
    status: string;
    source_material_id?: string;
};

let topics: Topic[] = [];
let sent: object[] = [];

beforeEach(async () => {
    topics = [
        { id: "1", name: "Articles", description: "A, an и the", status: "confirmed" },
        { id: "2", name: "Some / any", status: "suggested", source_material_id: "3" },
    ];
    sent = [];
    server.use(
        http.get(`${API_URL}/subjects/1/materials`, () => HttpResponse.json([])),
        http.get(`${API_URL}/subjects/1/topics`, () => HttpResponse.json(topics)),
        http.post<never, Topic>(`${API_URL}/subjects/1/topics`, async ({ request }) => {
            const input = await request.json();
            sent.push(input);
            const topic = { ...input, id: "9", status: "confirmed" };
            topics = [...topics, topic];
            return HttpResponse.json(topic, { status: 201 });
        }),
        http.patch<{ id: string }, Topic>(`${API_URL}/topics/:id`, async ({ params, request }) => {
            const input = await request.json();
            sent.push(input);
            topics = topics.map((topic) =>
                topic.id === params.id ? { ...topic, ...input } : topic
            );
            return HttpResponse.json(topics.find(({ id }) => id === params.id));
        }),
        http.delete<{ id: string }>(`${API_URL}/topics/:id`, ({ params }) => {
            sent.push({ deleted: params.id });
            topics = topics.filter(({ id }) => id !== params.id);
            return new HttpResponse(null, { status: 204 });
        })
    );
    await login("teacher@test.kz", "12345678");
    renderAt("/teacher/subjects/1/topics");
    await screen.findByRole("table");
});

function failWith(method: "patch" | "delete", id: string, status: number) {
    server.use(
        http[method](`${API_URL}/topics/${id}`, () => new HttpResponse(null, { status }), {
            once: true,
        })
    );
}

function press(name: string) {
    fireEvent.click(screen.getByRole("button", { name }));
}

function type(label: string, value: string) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

test("the teacher adds a topic of their own", async () => {
    press("Добавить тему");
    type("Название", "  Phrasal verbs ");
    type("Описание", "Глаголы с предлогами");
    press("Добавить");
    expect(await screen.findByRole("tab", { name: "Все 3" })).toBeInTheDocument();
    expect(sent).toEqual([{ name: "Phrasal verbs", description: "Глаголы с предлогами" }]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("row", { name: /Phrasal verbs/ })).toHaveTextContent(
        "Добавлена вручную"
    );
});

test("a topic needs a name that the server accepts", async () => {
    press("Добавить тему");
    type("Название", "   ");
    press("Добавить");
    expect(await screen.findByText("Заполните это поле")).toBeInTheDocument();
    type("Название", "ы".repeat(101));
    type("Описание", "ы".repeat(1001));
    await waitFor(() => expect(screen.getAllByText("Слишком длинное значение")).toHaveLength(2));
    expect(sent).toEqual([]);
    type("Название", "ы".repeat(100));
    type("Описание", "ы".repeat(1000));
    press("Добавить");
    await waitFor(() => expect(sent).toHaveLength(1));
});

test("a new name does not erase the description", async () => {
    press("Изменить «Articles»");
    expect(screen.getByLabelText("Название")).toHaveValue("Articles");
    expect(screen.getByLabelText("Описание")).toHaveValue("A, an и the");
    type("Название", "Articles: a, an, the");
    press("Сохранить");
    expect(await screen.findByRole("row", { name: /Articles: a, an, the/ })).toBeInTheDocument();
    expect(sent).toEqual([{ name: "Articles: a, an, the", description: "A, an и the" }]);
    await waitFor(() =>
        expect(
            screen.getByRole("button", { name: "Изменить «Articles: a, an, the»" })
        ).toHaveFocus()
    );
});

test("after an error the window keeps what was typed", async () => {
    failWith("patch", "2", 503);
    press("Изменить «Some / any»");
    type("Название", "Some and any");
    press("Сохранить");
    expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    expect(screen.getByLabelText("Название")).toHaveValue("Some and any");
    press("Сохранить");
    expect(await screen.findByRole("row", { name: /Some and any/ })).toHaveTextContent("Новая");
});

test("a topic deleted by a colleague cannot be renamed", async () => {
    failWith("patch", "2", 404);
    press("Изменить «Some / any»");
    press("Сохранить");
    expect(await screen.findByRole("alert")).toHaveTextContent("Этой темы уже нет");
});

test("a topic is deleted only after a confirmation", async () => {
    press("Удалить «Articles»");
    const dialog = screen.getByRole("dialog", { name: "Удалить тему?" });
    expect(dialog).toHaveTextContent("«Articles»");
    expect(dialog).toHaveTextContent("из готовых отчётов");
    press("Отмена");
    await waitFor(() =>
        expect(screen.getByRole("button", { name: "Удалить «Articles»" })).toHaveFocus()
    );
    expect(sent).toEqual([]);

    press("Удалить «Articles»");
    press("Удалить");
    expect(await screen.findByRole("tab", { name: "Все 1" })).toBeInTheDocument();
    expect(sent).toEqual([{ deleted: "1" }]);
    expect(screen.queryByRole("row", { name: /Articles/ })).not.toBeInTheDocument();
    await waitFor(() => expect(document.body).not.toHaveFocus());
});

test("a new topic is not in the reports yet", () => {
    press("Удалить «Some / any»");
    expect(screen.getByRole("dialog")).not.toHaveTextContent("отчётов");
});

test("after the last topic is deleted the page says how to get topics", async () => {
    topics = [];
    press("Удалить «Articles»");
    press("Удалить");
    expect(await screen.findByText("Пока нет тем")).toBeInTheDocument();
    await waitFor(() => expect(document.body).not.toHaveFocus());
});

test("a topic that is already deleted is not an error", async () => {
    server.use(
        http.delete(`${API_URL}/topics/2`, () => {
            topics = topics.slice(0, 1);
            return new HttpResponse(null, { status: 404 });
        })
    );
    press("Удалить «Some / any»");
    press("Удалить");
    expect(await screen.findByRole("tab", { name: "Все 1" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("a failed deletion can be repeated", async () => {
    failWith("delete", "2", 503);
    press("Удалить «Some / any»");
    press("Удалить");
    expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    press("Отмена");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    press("Удалить «Some / any»");
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
    press("Удалить");
    expect(await screen.findByRole("tab", { name: "Все 1" })).toBeInTheDocument();
});

test("the window stays open while a topic is being saved", async () => {
    server.use(
        http.patch(`${API_URL}/topics/2`, async () => {
            await delay(150);
            return new HttpResponse(null, { status: 503 });
        })
    );
    press("Изменить «Some / any»");
    press("Сохранить");
    await waitFor(() => expect(screen.getByRole("button", { name: "Отмена" })).toBeDisabled());
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    press("Отмена");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    press("Изменить «Some / any»");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("a finished confirmation does not touch the text being typed", async () => {
    server.use(
        http.post(`${API_URL}/topics/2/confirm`, async () => {
            await delay(150);
            topics = topics.map((topic) => ({ ...topic, status: "confirmed" }));
            return HttpResponse.json(topics[1]);
        })
    );
    press("Подтвердить новые");
    press("Добавить тему");
    type("Название", "Phrasal verbs");
    const input = screen.getByLabelText<HTMLInputElement>("Название");
    await waitFor(() => expect(screen.queryByText("Подтвердить новые")).not.toBeInTheDocument());
    await delay(50);
    expect(input).toHaveFocus();
    expect(input.selectionStart).toBe(input.selectionEnd);
});
