import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, test } from "vitest";
import { API_URL, login } from "@/api/client";
import { renderAt, server, startServer } from "./helpers";
import { english, math, setLessons, setSubjects } from "./studentHistory";

startServer();

async function openMap(search = "") {
    await login("parent@test.kz", "12345678");
    renderAt("/parent/map" + search);
}

async function readMap(name: string) {
    const table = await screen.findByRole("table", { name: "Карта знаний · " + name });
    return within(table)
        .getAllByRole("row")
        .slice(1)
        .map((row) => {
            const [topic, percent, date] = within(row).getAllByRole("cell");
            return [topic.firstChild!.textContent, percent.textContent, date.textContent];
        });
}

test("a parent opens the map of a child from the main page", async () => {
    await login("parent@test.kz", "12345678");
    renderAt("/parent/home");
    const topics = await screen.findByRole("region", { name: "Как идут темы" });
    fireEvent.click(within(topics).getByRole("link", { name: "Карта знаний" }));
    expect(
        await screen.findByRole("heading", { name: "Карта знаний · Айгерим" })
    ).toBeInTheDocument();
    expect(await readMap("Айгерим")).toEqual([
        ["Рассказ о прошлом (Present Perfect и Past Simple)", "0 %", "14 декабря"],
        ["Формы неправильных глаголов", "50 %", "14 декабря"],
        ["Рассказ об опыте (Present Perfect)", "50 %", "11 декабря"],
        ["Вопросы об опыте", "100 %", "14 декабря"],
        ["Слова о путешествиях", "100 %", "14 декабря"],
        ["Рассказ о прошлом с датой (Past Simple)", "100 %", "7 декабря"],
    ]);
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/индекс|диаризаци|транскрипт|LLM|WER/i);
});

test("the map of the other child opens on the same page", async () => {
    await openMap("?child=1");
    await readMap("Айгерим");
    const sidebar = screen.getByRole("complementary");
    fireEvent.click(within(sidebar).getByRole("link", { name: /Тимур/ }));
    const topics = await readMap("Тимур");
    expect(topics[0]).toEqual(["Теорема Виета", "0 %", "15 декабря"]);
    expect(screen.queryByText(/Рассказ о прошлом/)).not.toBeInTheDocument();
});

test("a parent chooses one of several subjects, the child stays the same", async () => {
    setSubjects(english, math);
    setLessons([
        { date: "2026-12-14", topics: [["Рассказ о прошлом", 79.9]] },
        { date: "2026-12-12", subject_id: "2", topics: [["Неравенства", 100]] },
    ]);
    await openMap("?child=1");
    expect(await readMap("Айгерим")).toEqual([["Рассказ о прошлом", "79 %", "14 декабря"]]);
    const subject = screen.getByRole("combobox", { name: "Предмет" });
    expect(subject).toHaveDisplayValue("Английский язык");
    fireEvent.change(subject, { target: { value: "2" } });
    expect(subject).toHaveDisplayValue("Математика");
    expect(await readMap("Айгерим")).toEqual([["Неравенства", "100 %", "12 декабря"]]);
    const menu = within(screen.getByRole("complementary"));
    expect(menu.getByRole("link", { name: "Главная" })).toHaveAttribute(
        "href",
        "/parent/home?child=1"
    );
});

test("a child without assessed topics has no map yet", async () => {
    setLessons([{ date: "2026-12-14", topics: [["Рассказ о прошлом", null]] }]);
    await openMap();
    expect(
        await screen.findByRole("heading", { name: "Карты знаний пока нет" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
});

test.each(["students", "lessons", "lessons/:id/report"])(
    "the map of a child can be loaded again after an error, %s",
    async (path) => {
        setLessons([{ date: "2026-12-14", topics: [["Рассказ о прошлом", 0]] }]);
        server.use(
            http.get(`${API_URL}/${path}`, () => new HttpResponse(null, { status: 503 }), {
                once: true,
            })
        );
        await openMap();
        fireEvent.click(await screen.findByRole("button", { name: "Повторить" }));
        expect(await readMap("Айгерим")).toHaveLength(1);
        await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    }
);
