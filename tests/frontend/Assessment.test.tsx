import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { API_URL, login } from "@/api/client";
import { renderAt, server, startServer } from "./helpers";
import { analysis, createTopic, lesson } from "./reportData";

vi.mock("wavesurfer.js", () => ({ default: { create: () => ({ destroy: () => {} }) } }));

startServer();

const saved = vi.fn();

beforeEach(() => {
    saved.mockClear();
    setTopics([
        createTopic("Present Perfect", "not_learned"),
        createTopic("Irregular verbs", "partly_learned"),
        createTopic("Questions", "learned", { confirmed_at: "2026-12-15T10:00:00Z" }),
        createTopic("Used to", "not_assessed"),
    ]);
});

afterEach(() => {
    vi.useRealTimers();
});

function setTopics(topics: ReturnType<typeof createTopic>[]) {
    server.use(
        http.get(`${API_URL}/lessons`, () => HttpResponse.json([lesson])),
        http.get(`${API_URL}/lessons/4/audio`, () =>
            HttpResponse.json({ url: "https://storage.test/recording" })
        ),
        http.get(`${API_URL}/lessons/4/analysis`, () => HttpResponse.json({ ...analysis, topics })),
        http.patch<{ id: string }, { status: string }>(
            `${API_URL}/lessons/4/topics/:id`,
            async ({ params, request }) => {
                const body = await request.json();
                saved(params.id, body);
                topics = topics.map((topic) =>
                    topic.title === params.id
                        ? { ...topic, status: body.status, confirmed_at: "2026-12-29T10:00:00Z" }
                        : topic
                );
                return HttpResponse.json({ ...analysis, topics });
            }
        )
    );
}

function failWith(status: number) {
    server.use(
        http.patch(`${API_URL}/lessons/4/topics/:id`, () => new HttpResponse(null, { status }))
    );
}

async function openReport() {
    await login("teacher@test.kz", "12345678");
    renderAt("/teacher/lessons/4");
}

async function findCard(title: string) {
    return (await screen.findByRole("heading", { name: title })).closest("li")!;
}

async function press(name: string) {
    fireEvent.click(await screen.findByRole("button", { name }));
}

test("the teacher confirms the status", async () => {
    await openReport();
    const card = await findCard("Present Perfect");
    expect(screen.getByText("Проверено 1 из 4")).toBeInTheDocument();
    await press("Подтвердить «Present Perfect»");

    expect(await within(card).findByText("Подтверждено вами")).toBeInTheDocument();
    expect(saved).toHaveBeenCalledWith("Present Perfect", { status: "not_learned" });
    expect(screen.getByText("Проверено 2 из 4")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Статус подтверждён");
    expect(within(card).queryByText("Подтвердить")).not.toBeInTheDocument();
});

test("the keyboard stays in the card when its button disappears", async () => {
    await openReport();
    const card = await findCard("Present Perfect");
    await press("Подтвердить «Present Perfect»");
    await within(card).findByText("Подтверждено вами");
    expect(card).toHaveFocus();
});

test("the message about saving goes away", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await openReport();
    await press("Подтвердить «Present Perfect»");
    expect(await screen.findByText(/^Статус подтверждён/)).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(screen.queryByText(/^Статус подтверждён/)).not.toBeInTheDocument();
});

test("the teacher changes the status", async () => {
    await openReport();
    await press("Изменить «Present Perfect»");
    const dialog = within(await screen.findByRole("dialog", { name: "Изменить статус темы" }));
    expect(dialog.getByText("Тема «Present Perfect»")).toBeInTheDocument();
    expect(dialog.getByText("Оценка системы").parentElement).toHaveTextContent("Не усвоено");
    expect(dialog.getByRole("radio", { name: /^Не усвоено/ })).toBeChecked();

    fireEvent.click(dialog.getByRole("radio", { name: /^Усвоено частично/ }));
    fireEvent.click(dialog.getByRole("button", { name: "Сохранить" }));

    const card = within(await findCard("Present Perfect"));
    expect(await card.findByText("Изменено вами · система: не усвоено")).toBeInTheDocument();
    expect(saved).toHaveBeenCalledWith("Present Perfect", { status: "partly_learned" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Статус изменён");
});

test("an open window does not silence the message for screen readers", async () => {
    await openReport();
    await press("Изменить «Present Perfect»");
    await screen.findByRole("dialog");
    expect(screen.queryByRole("heading", { name: "Present Perfect" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toBeInTheDocument();
});

test("the window opens on the current status", async () => {
    await openReport();
    await press("Изменить «Irregular verbs»");
    expect(await screen.findByRole("radio", { name: /^Усвоено частично/ })).toHaveFocus();
});

test("the same status in the window is a confirmation", async () => {
    await openReport();
    await press("Изменить «Present Perfect»");
    await press("Сохранить");
    const card = within(await findCard("Present Perfect"));
    expect(await card.findByText("Подтверждено вами")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Статус подтверждён");
});

test("a checked topic can still be corrected", async () => {
    await openReport();
    await press("Подробнее о теме «Questions»");
    await press("Изменить «Questions»");
    fireEvent.click(await screen.findByRole("radio", { name: /^Не усвоено/ }));
    await press("Сохранить");
    const card = within(await findCard("Questions"));
    expect(await card.findByText("Изменено вами · система: усвоено")).toBeInTheDocument();
});

test("a topic without an assessment needs a choice", async () => {
    await openReport();
    await press("Изменить «Used to»");
    await press("Сохранить");
    expect(await screen.findByText("Выберите оценку")).toBeInTheDocument();
    expect(saved).not.toHaveBeenCalled();
});

test.each([
    [503, "Ошибка сервера. Попробуйте ещё раз"],
    [404, "Этой темы уже нет. Обновите страницу"],
])("after the error %i the topic can be confirmed again", async (status, text) => {
    failWith(status);
    await openReport();
    await press("Подтвердить «Present Perfect»");
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(screen.getByRole("button", { name: "Подтвердить «Present Perfect»" })).toBeEnabled();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
});

test("after an error the window keeps the choice", async () => {
    failWith(503);
    await openReport();
    await press("Изменить «Present Perfect»");
    fireEvent.click(await screen.findByRole("radio", { name: /^Усвоено частично/ }));
    await press("Сохранить");
    expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    expect(screen.getByRole("radio", { name: /^Усвоено частично/ })).toBeChecked();
});

test("the window stays open while the status is being saved", async () => {
    let finish = () => {};
    const saving = new Promise<void>((resolve) => (finish = resolve));
    server.use(http.patch(`${API_URL}/lessons/4/topics/:id`, () => saving));
    await openReport();
    await press("Изменить «Present Perfect»");
    await press("Сохранить");
    await waitFor(() => expect(screen.getByRole("button", { name: "Сохранить" })).toBeDisabled());
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    finish();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

test("a topic outside the material can be added to the subject", async () => {
    const added = vi.fn();
    server.use(
        http.post(`${API_URL}/subjects/1/topics`, async ({ request }) => {
            added(await request.json());
            return HttpResponse.json({}, { status: 201 });
        })
    );
    await openReport();
    await press("Добавить тему «Articles a / an / the»");
    const name = await screen.findByRole("textbox", { name: "Название" });
    expect(name).toHaveValue("Articles a / an / the");
    fireEvent.change(name, { target: { value: "Articles" } });
    await press("Добавить");
    expect(await screen.findByText(/^Тема добавлена/)).toBeInTheDocument();
    expect(added).toHaveBeenCalledWith({ name: "Articles", description: "" });
});
