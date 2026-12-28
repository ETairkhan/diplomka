import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { beforeEach, expect, test } from "vitest";
import { API_URL, login } from "@/api/client";
import { renderAt, server, startServer } from "./helpers";

startServer();

let topics: { id: string; name: string; description?: string; status: string }[] = [];
let sent: string[] = [];

beforeEach(async () => {
    topics = [
        { id: "1", name: "Some / any", status: "suggested" },
        { id: "2", name: "Any and some", status: "suggested" },
        { id: "3", name: "Quantifiers", status: "confirmed" },
        { id: "4", name: "Articles", status: "confirmed" },
    ];
    sent = [];
    server.use(
        http.get(`${API_URL}/subjects/1/materials`, () => HttpResponse.json([])),
        http.get(`${API_URL}/subjects/1/topics`, () => HttpResponse.json(topics)),
        http.post<{ id: string }>(`${API_URL}/topics/:id/confirm`, ({ params }) => {
            topics = topics.map((topic) =>
                topic.id === params.id ? { ...topic, status: "confirmed" } : topic
            );
            return HttpResponse.json({});
        }),
        http.post<{ id: string }, { target_topic_id: string }>(
            `${API_URL}/topics/:id/merge`,
            async ({ params, request }) => {
                sent.push(`${params.id} > ${(await request.json()).target_topic_id}`);
                topics = topics.map((topic) =>
                    topic.id === params.id ? { ...topic, status: "merged" } : topic
                );
                return new HttpResponse(null, { status: 204 });
            }
        ),
        http.delete<{ id: string }>(`${API_URL}/topics/:id`, ({ params }) => {
            sent.push(`delete ${params.id}`);
            topics = topics.filter(({ id }) => id !== params.id);
            return new HttpResponse(null, { status: 204 });
        })
    );
    await login("teacher@test.kz", "12345678");
    renderAt("/teacher/subjects/1/topics");
    await screen.findByRole("table");
});

function press(name: string) {
    fireEvent.click(screen.getByRole("button", { name }));
}

function select(...names: string[]) {
    names.forEach((name) =>
        fireEvent.click(screen.getByRole("checkbox", { name: `Выбрать «${name}»` }))
    );
}

function selectAll() {
    return screen.getByRole<HTMLInputElement>("checkbox", { name: "Выбрать все темы" });
}

test("the bar counts the selected topics until they are cleared", async () => {
    expect(screen.queryByText(/Выбрано/)).not.toBeInTheDocument();
    select("Some / any");
    expect(screen.getByRole("status")).toHaveTextContent("Выбрано: 1 тема");
    expect(screen.getByRole("button", { name: "Объединить" })).toBeDisabled();
    select("Articles");
    expect(screen.getByRole("status")).toHaveTextContent("Выбрано: 2 темы");
    expect(selectAll().indeterminate).toBe(true);
    select("Articles");
    expect(screen.getByRole("status")).toHaveTextContent("Выбрано: 1 тема");
    press("Снять выделение");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(document.body).not.toHaveFocus();
});

test("all topics of the open tab are selected at once", async () => {
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Новые 2" }));
    fireEvent.click(selectAll());
    expect(screen.getByRole("status")).toHaveTextContent("Выбрано: 2 темы");
    expect(selectAll()).toBeChecked();
    expect(selectAll().indeterminate).toBe(false);
    fireEvent.click(selectAll());
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    fireEvent.click(selectAll());
    press("Подтвердить «Some / any»");
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Выбрано: 1 тема"));
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Все 4" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

test("the confirmed topic is offered to stay after a merge", async () => {
    select("Some / any", "Any and some", "Quantifiers");
    press("Объединить");
    const dialog = screen.getByRole("dialog", { name: "Объединить темы" });
    expect(within(dialog).getAllByRole("radio")).toHaveLength(3);
    expect(within(dialog).getByRole("radio", { name: /Quantifiers/ })).toBeChecked();
    expect(within(dialog).getByRole("radio", { name: /Quantifiers/ })).toHaveFocus();
    fireEvent.click(within(dialog).getByRole("button", { name: "Объединить" }));
    expect(await screen.findByRole("tab", { name: "Все 2" })).toBeInTheDocument();
    expect(sent).toEqual(["1 > 3", "2 > 3"]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    await waitFor(() => expect(document.body).not.toHaveFocus());
});

test("the teacher chooses another topic to stay", async () => {
    select("Some / any", "Any and some");
    press("Объединить");
    expect(screen.getByRole("radio", { name: /Some \/ any/ })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: /Any and some/ }));
    press("Объединить");
    expect(await screen.findByRole("tab", { name: "Все 3" })).toBeInTheDocument();
    expect(sent).toEqual(["1 > 2"]);
});

test("a merge that stopped halfway goes on with the rest", async () => {
    server.use(
        http.post(`${API_URL}/topics/2/merge`, () => new HttpResponse(null, { status: 503 }), {
            once: true,
        })
    );
    select("Some / any", "Any and some", "Quantifiers");
    press("Объединить");
    press("Объединить");
    expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    await waitFor(() => expect(screen.getAllByRole("radio")).toHaveLength(2));
    press("Объединить");
    expect(await screen.findByRole("tab", { name: "Все 2" })).toBeInTheDocument();
    expect(sent).toEqual(["1 > 3", "2 > 3"]);
});

test("if a colleague has deleted one of the topics the window says so", async () => {
    server.use(
        http.post(`${API_URL}/topics/1/merge`, () => {
            topics = topics.slice(1);
            return new HttpResponse(null, { status: 404 });
        })
    );
    select("Some / any", "Quantifiers");
    press("Объединить");
    press("Объединить");
    expect(await screen.findByRole("alert")).toHaveTextContent("Одной из тем уже нет");
    await waitFor(() => expect(screen.getAllByRole("radio")).toHaveLength(1));
    expect(
        within(screen.getByRole("dialog")).getByRole("button", { name: "Объединить" })
    ).toBeDisabled();
});

test("several topics are deleted together", async () => {
    select("Some / any", "Articles");
    press("Удалить");
    const dialog = screen.getByRole("dialog", { name: "Удалить выбранные темы?" });
    expect(dialog).toHaveTextContent("Темы «Some / any», «Articles» исчезнут");
    expect(dialog).toHaveTextContent("из готовых отчётов");
    press("Удалить");
    expect(await screen.findByRole("tab", { name: "Все 2" })).toBeInTheDocument();
    expect(sent).toEqual(["delete 1", "delete 4"]);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    await waitFor(() => expect(document.body).not.toHaveFocus());
});

test("a deletion that stopped halfway goes on with the rest", async () => {
    server.use(
        http.delete(`${API_URL}/topics/2`, () => new HttpResponse(null, { status: 503 }), {
            once: true,
        })
    );
    select("Some / any", "Any and some");
    press("Удалить");
    press("Удалить");
    expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    expect(await screen.findByRole("dialog", { name: "Удалить тему?" })).toHaveTextContent(
        "Тема «Any and some» исчезнет"
    );
    press("Удалить");
    expect(await screen.findByRole("tab", { name: "Все 2" })).toBeInTheDocument();
    expect(sent).toEqual(["delete 1", "delete 2"]);
});

test.each([
    ["Удалить", http.delete],
    ["Объединить", http.post],
])("the window «%s» stays open while the server is working", async (action, method) => {
    server.use(
        method(`${API_URL}/topics/1*`, async () => {
            await delay(150);
            return new HttpResponse(null, { status: 503 });
        })
    );
    select("Some / any", "Articles");
    press(action);
    press(action);
    await waitFor(() => expect(screen.getByRole("button", { name: "Отмена" })).toBeDisabled());
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    press("Отмена");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

test("topics with the same name differ by their descriptions", async () => {
    topics = [
        { id: "5", name: "Past Simple", description: "Правильные глаголы", status: "confirmed" },
        { id: "6", name: "Past Simple", description: "Неправильные глаголы", status: "confirmed" },
    ];
    press("Подтвердить «Some / any»");
    await screen.findByRole("tab", { name: "Все 2" });
    fireEvent.click(selectAll());
    press("Объединить");
    fireEvent.click(screen.getByRole("radio", { name: /Неправильные глаголы/ }));
    press("Объединить");
    await waitFor(() => expect(sent).toEqual(["5 > 6"]));
});
