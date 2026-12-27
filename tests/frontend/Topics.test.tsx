import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { onlineManager } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, test } from "vitest";
import { API_URL, login } from "@/api/client";
import { renderAt, server, startServer } from "./helpers";

startServer();

const food = {
    id: "3",
    file_name: "Unit 6 — Food.docx",
    size_bytes: 1_153_434,
    status: "ready",
    created_at: "2026-12-20T09:00:00Z",
};

function createTopic(id: string, name: string, status = "suggested", fields = {}) {
    return { id, name, status, source_material_id: "3", ...fields };
}

let files: object[] = [];
let topics: ReturnType<typeof createTopic>[] = [];
let confirmed: string[] = [];

beforeEach(() => {
    files = [food];
    topics = [
        createTopic("1", "Articles", "confirmed"),
        createTopic("2", "Food vocabulary"),
        createTopic("3", "Some / any", "suggested", {
            description: "Some и any в вопросах",
            location: "Разделы: 4",
        }),
    ];
    confirmed = [];
    server.use(
        http.get(`${API_URL}/subjects/1/materials`, () => HttpResponse.json(files)),
        http.get(`${API_URL}/subjects/1/topics`, () => HttpResponse.json(topics)),
        http.post<{ id: string }>(`${API_URL}/topics/:id/confirm`, ({ params }) => {
            const topic = topics.find(({ id }) => id === params.id)!;
            confirmed.push(topic.id);
            topic.status = "confirmed";
            return HttpResponse.json(topic);
        })
    );
});

async function openPage(path = "/teacher/subjects/1/topics") {
    await login("teacher@test.kz", "12345678");
    renderAt(path);
}

function rowNames() {
    const [, ...rows] = screen.getAllByRole("row");
    return rows.map((row) => within(row).getAllByRole("cell")[1].textContent);
}

test("the topics open from the materials of the subject", async () => {
    await openPage("/teacher/subjects/1");
    fireEvent.click(await screen.findByRole("link", { name: "Темы предмета" }));
    expect(
        await screen.findByRole("heading", { name: "Темы: Английский язык" })
    ).toBeInTheDocument();
    fireEvent.click(
        within(screen.getByRole("navigation", { name: "Путь к странице" })).getByRole("link")
    );
    expect(
        await screen.findByRole("heading", { name: "Материалы: Английский язык" })
    ).toBeInTheDocument();
});

test("new topics come first and show where they are from", async () => {
    await openPage();
    await screen.findByRole("table");
    expect(rowNames()).toEqual([
        expect.stringContaining("Food vocabulary"),
        expect.stringContaining("Some / any"),
        expect.stringContaining("Articles"),
    ]);
    const row = screen.getByRole("row", { name: /Some \/ any/ });
    const [, ...cells] = within(row).getAllByRole("cell");
    expect(cells[0]).toHaveTextContent("Some и any в вопросах");
    expect(cells[1]).toHaveTextContent("Unit 6 — Food.docx");
    expect(cells[1]).toHaveTextContent("Разделы: 4");
    expect(cells[2]).toHaveTextContent("Новая");
    expect(
        screen.getByText(/Из файла «Unit 6 — Food.docx» предложено 2 новые темы/)
    ).toBeInTheDocument();
});

test("a topic without a file explains where it is from", async () => {
    topics = [
        createTopic("1", "Phrasal verbs", "confirmed", { source_material_id: null }),
        createTopic("2", "Reported speech", "confirmed", { source_material_id: "old" }),
    ];
    await openPage();
    expect(await screen.findByRole("row", { name: /Phrasal verbs/ })).toHaveTextContent(
        "Добавлена вручную"
    );
    expect(screen.getByRole("row", { name: /Reported speech/ })).toHaveTextContent("Файл заменён");
    expect(screen.queryByRole("button", { name: "Подтвердить новые" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Из файла/)).not.toBeInTheDocument();
});

test("the tabs count and filter the topics", async () => {
    topics.push(createTopic("4", "Any / some", "merged"), createTopic("5", "Page 1", "rejected"));
    await openPage();
    expect(await screen.findByRole("tab", { name: "Все 3" })).toHaveAttribute(
        "aria-selected",
        "true"
    );
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Подтверждённые 1" }));
    expect(rowNames()).toEqual([expect.stringContaining("Articles")]);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Новые 2" }));
    expect(rowNames()).toHaveLength(2);
    expect(screen.queryByRole("row", { name: /Articles/ })).not.toBeInTheDocument();
});

test("one topic is confirmed", async () => {
    await openPage();
    fireEvent.click(await screen.findByRole("button", { name: "Подтвердить «Some / any»" }));
    expect(await screen.findByRole("tab", { name: "Новые 1" })).toBeInTheDocument();
    expect(confirmed).toEqual(["3"]);
    expect(screen.getByRole("row", { name: /Some \/ any/ })).toHaveTextContent("Подтверждена");
    expect(
        screen.queryByRole("button", { name: "Подтвердить «Some / any»" })
    ).not.toBeInTheDocument();
    await waitFor(() => expect(document.body).not.toHaveFocus());
});

test("all new topics are confirmed at once", async () => {
    await openPage();
    fireEvent.click(await screen.findByRole("button", { name: "Подтвердить новые" }));
    expect(await screen.findByRole("tab", { name: "Новые 0" })).toBeInTheDocument();
    expect(confirmed).toEqual(["2", "3"]);
    expect(screen.queryByText(/Из файла/)).not.toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Новые 0" }));
    expect(screen.getByText("Здесь пока нет тем")).toBeInTheDocument();
});

test("after an error the list shows what is left to confirm", async () => {
    server.use(
        http.post(`${API_URL}/topics/3/confirm`, () => new HttpResponse(null, { status: 503 }))
    );
    await openPage();
    fireEvent.click(await screen.findByRole("button", { name: "Подтвердить новые" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    expect(await screen.findByRole("tab", { name: "Новые 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Подтвердить «Some / any»" })).toBeEnabled();
});

test("a topic that a colleague has already confirmed is not an error", async () => {
    server.use(
        http.post(`${API_URL}/topics/2/confirm`, () => {
            topics[1].status = "confirmed";
            return new HttpResponse(null, { status: 409 });
        })
    );
    await openPage();
    fireEvent.click(await screen.findByRole("button", { name: "Подтвердить новые" }));
    expect(await screen.findByRole("tab", { name: "Новые 0" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("without a connection the teacher sees an error", async () => {
    server.use(http.post(`${API_URL}/topics/2/confirm`, () => HttpResponse.error()));
    await openPage();
    const button = await screen.findByRole("button", { name: "Подтвердить «Food vocabulary»" });
    onlineManager.setOnline(false);
    try {
        fireEvent.click(button);
        expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    } finally {
        onlineManager.setOnline(true);
    }
});

test("a subject without topics says how to get them", async () => {
    topics = [];
    await openPage();
    expect(await screen.findByText("Пока нет тем")).toBeInTheDocument();
    expect(screen.getByText(/Загрузите материал/)).toBeInTheDocument();
});

test("if the topics do not load the teacher can try again", async () => {
    server.use(
        http.get(`${API_URL}/subjects/1/topics`, () => new HttpResponse(null, { status: 503 }), {
            once: true,
        })
    );
    await openPage();
    fireEvent.click(await screen.findByRole("button", { name: "Повторить" }));
    expect(await screen.findByRole("row", { name: /Articles/ })).toBeInTheDocument();
});

test("an unknown subject leads back to the list of subjects", async () => {
    await openPage("/teacher/subjects/404/topics");
    expect(
        await screen.findByRole("heading", { name: "Предметы и материалы" })
    ).toBeInTheDocument();
});
