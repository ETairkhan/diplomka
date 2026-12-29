import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, test } from "vitest";
import { API_URL, login } from "@/api/client";
import { renderAt, server, startServer } from "./helpers";
import { english, math, setLessons, setSubjects } from "./studentHistory";

startServer();

async function openMap(path = "/student/map") {
    await login("student@test.kz", "12345678");
    renderAt(path);
}

async function readColumns() {
    await screen.findByRole("region", { name: /Получается/ });
    return screen.getAllByRole("region").map((column) => [
        within(column).getByRole("heading", { level: 2 }).textContent,
        ...within(column)
            .queryAllByRole("listitem")
            .map((item) => item.textContent),
    ]);
}

test("the topics of a student are in three columns", async () => {
    await login("student@test.kz", "12345678");
    renderAt("/student");
    fireEvent.click(await screen.findByRole("link", { name: "Вся карта знаний" }));
    const columns = await readColumns();
    expect(columns.map(([title]) => title)).toEqual([
        "Нужно повторить 1",
        "Почти получилось 2",
        "Получается 3",
    ]);
    expect(columns[0][1]).toBe(
        "Present Perfect vs Past Simple0 %Последний раз на уроке 14 декабря"
    );
    expect(screen.getByRole("combobox", { name: "Предмет" })).toHaveDisplayValue("Английский язык");
});

test("a topic has the percent and the date of the latest lesson with it", async () => {
    setLessons([
        { date: "2026-12-16", status: "processing" },
        {
            date: "2026-12-14",
            topics: [
                ["Past Simple", 79.9],
                ["Used to", null],
            ],
        },
        {
            date: "2026-12-07",
            topics: [
                ["Past Simple", 0],
                ["Vocabulary", 80],
            ],
        },
    ]);
    await openMap();
    expect(await readColumns()).toEqual([
        ["Нужно повторить 0"],
        ["Почти получилось 1", "Past Simple79 %Последний раз на уроке 14 декабря"],
        ["Получается 1", "Vocabulary80 %Последний раз на уроке 7 декабря"],
    ]);
    expect(screen.getByRole("region", { name: /Нужно повторить/ })).toHaveTextContent(
        "Таких тем нет"
    );
});

test("a student chooses the subject", async () => {
    setSubjects(english, math);
    setLessons([
        { date: "2026-12-14", topics: [["Past Simple", 0]] },
        { date: "2026-12-12", subject_id: "2", topics: [["Неравенства", 100]] },
    ]);
    await openMap("/student/map?subject=2");
    expect(await screen.findByRole("heading", { name: "Неравенства" })).toBeInTheDocument();
    expect(screen.queryByText("Past Simple")).not.toBeInTheDocument();

    const subject = screen.getByRole("combobox", { name: "Предмет" });
    expect(subject).toHaveDisplayValue("Математика");
    fireEvent.change(subject, { target: { value: "1" } });
    expect(subject).toHaveDisplayValue("Английский язык");
    expect(screen.getByRole("heading", { name: "Past Simple" })).toBeInTheDocument();
    expect(screen.queryByText("Неравенства")).not.toBeInTheDocument();
});

test("a subject taught in two languages is listed once", async () => {
    setSubjects(english, { ...english, enrollment_id: "1-3", teaching_language: "ru" }, math);
    setLessons([{ date: "2026-12-14", topics: [["Past Simple", 0]] }]);
    await openMap();
    const subject = await screen.findByRole("combobox", { name: "Предмет" });
    expect(
        within(subject)
            .getAllByRole("option")
            .map((option) => option.textContent)
    ).toEqual(["Английский язык", "Математика"]);
});

test("a subject without assessed topics has no map yet", async () => {
    setSubjects(math);
    setLessons([
        { date: "2026-12-14", topics: [["Past Simple", 0]] },
        { date: "2026-12-12", subject_id: "2", topics: [["Неравенства", null]] },
    ]);
    await openMap("/student/map?subject=1");
    expect(
        await screen.findByRole("heading", { name: "Карты знаний пока нет" })
    ).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Предмет" })).toHaveDisplayValue("Математика");
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
});

test("a student without subjects has nothing to choose from", async () => {
    setSubjects();
    setLessons([]);
    await openMap();
    expect(
        await screen.findByRole("heading", { name: "Карты знаний пока нет" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
});

test.each(["students", "lessons", "lessons/:id/report"])(
    "the map can be loaded again after an error, %s",
    async (path) => {
        setLessons([{ date: "2026-12-14", topics: [["Past Simple", 0]] }]);
        server.use(
            http.get(`${API_URL}/${path}`, () => new HttpResponse(null, { status: 503 }), {
                once: true,
            })
        );
        await openMap();
        const retry = await screen.findByRole("button", { name: "Повторить" });
        const seen: string[] = [];
        const watcher = new MutationObserver(() => seen.push(document.body.textContent));
        watcher.observe(document.body, { childList: true, subtree: true });
        fireEvent.click(retry);
        expect(await screen.findByRole("heading", { name: "Past Simple" })).toBeInTheDocument();
        watcher.disconnect();
        await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
        expect(seen.filter((text) => text.includes("Карты знаний пока нет"))).toEqual([]);
    }
);
