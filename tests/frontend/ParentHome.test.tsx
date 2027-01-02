import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { expect, test } from "vitest";
import { API_URL, login } from "@/api/client";
import { renderAt, server, startServer } from "./helpers";
import { english, math, setLessons, setSubjects } from "./studentHistory";
import type { History } from "./studentHistory";

startServer();

const history: History = [
    { date: "2026-12-16", status: "processing" },
    {
        date: "2026-12-14",
        topics: [
            ["Рассказ о прошлом", 0],
            ["Формы глаголов", 79.9],
            ["Слова о путешествиях", 80],
            ["Привычки в прошлом", null],
        ],
    },
    { date: "2026-12-11", topics: [["Рассказ о прошлом", 100]] },
];

async function open(path = "/parent") {
    await login("parent@test.kz", "12345678");
    renderAt(path);
}

function getSwitch() {
    const sidebar = screen.getByRole("complementary");
    return within(sidebar).getByRole("navigation", { name: "Ребёнок" });
}

function readList(region: HTMLElement) {
    return within(region)
        .getAllByRole("listitem")
        .map((item) => item.textContent);
}

test("a parent sees the last report, the topics and the reports of a child", async () => {
    await open();
    expect(
        await screen.findByRole("heading", { name: "Айгерим · Английский язык" })
    ).toBeInTheDocument();
    expect(screen.getByText("Преподаватель Алия Нурланова")).toBeInTheDocument();
    const last = await screen.findByRole("region", { name: "Последний отчёт · 14 декабря" });
    expect(last).toHaveTextContent("Айгерим много говорила по-английски");
    expect(within(last).getByRole("link", { name: "Открыть отчёт" })).toHaveAttribute(
        "href",
        "/parent/reports/4?child=1"
    );
    expect(readList(screen.getByRole("region", { name: "Как идут темы" }))).toEqual([
        "Хорошо понимает3 темы",
        "Почти получается2 темы",
        "Нужна помощь1 тема",
    ]);
});

test("a parent switches between the children and the menu keeps the choice", async () => {
    await open();
    await screen.findByRole("region", { name: /Последний/ });
    expect(within(getSwitch()).getByRole("link", { name: /Айгерим/ })).toHaveAttribute(
        "aria-current",
        "true"
    );
    fireEvent.click(within(getSwitch()).getByRole("link", { name: /Тимур/ }));
    expect(await screen.findByRole("heading", { name: "Тимур · Математика" })).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: /Последний урок/ })).toHaveTextContent(
        "Тимур уверенно"
    );
    expect(within(getSwitch()).getByRole("link", { name: /Тимур/ })).toHaveAttribute(
        "aria-current",
        "true"
    );
    expect(within(getSwitch()).getByRole("link", { name: /Айгерим/ })).not.toHaveAttribute(
        "aria-current"
    );

    fireEvent.click(screen.getByRole("link", { name: "Отчёты по урокам" }));
    expect(
        await screen.findByRole("heading", { name: "Отчёты по урокам · Тимур" })
    ).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /15 декабря/ })).toHaveAttribute(
        "href",
        "/parent/reports/3?child=3"
    );
    expect(screen.queryByText(/14 декабря/)).not.toBeInTheDocument();
});

test("the reports of one child are never shown under the name of the other", async () => {
    await open();
    await screen.findByRole("region", { name: /Последний/ });
    server.use(
        http.get(`${API_URL}/lessons/3/report`, async () => {
            await delay("infinite");
        })
    );
    fireEvent.click(within(getSwitch()).getByRole("link", { name: /Тимур/ }));
    await screen.findByRole("heading", { name: "Тимур · Математика" });
    expect(screen.queryByRole("region", { name: /Последний/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Как идут темы" })).not.toBeInTheDocument();
});

test("a child of somebody else cannot be chosen by the address", async () => {
    await open("/parent/home?child=2");
    expect(
        await screen.findByRole("heading", { name: "Айгерим · Английский язык" })
    ).toBeInTheDocument();
    expect(screen.queryByText(/Даурен/)).not.toBeInTheDocument();
});

test("there is nothing to switch when there is one child", async () => {
    setSubjects(english, math);
    setLessons(history);
    await open();
    expect(
        await screen.findByRole("heading", { name: "Айгерим · Английский язык, Математика" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Ребёнок" })).not.toBeInTheDocument();
});

test("the topics of the last lesson go from the best one to the hardest one", async () => {
    setLessons(history);
    await open();
    const last = await screen.findByRole("region", { name: "Последний отчёт · 14 декабря" });
    expect(readList(last)).toEqual([
        "Слова о путешествиях Хорошо понимает",
        "Формы глаголов Почти получается",
        "Рассказ о прошлом Нужна помощь",
    ]);
});

test("a lesson with a missing report does not take the place of the last report", async () => {
    setLessons(history.slice(1));
    server.use(
        http.get(
            `${API_URL}/lessons/2026-12-14/report`,
            () => new HttpResponse(null, { status: 404 })
        )
    );
    await open();
    expect(
        await screen.findByRole("region", { name: "Последний отчёт · 11 декабря" })
    ).toBeInTheDocument();
    const reports = screen.getByRole("region", { name: "Отчёты по урокам" });
    expect(readList(reports)).toEqual(["Отчёта нет14 декабря", "Путешествия11 декабря"]);
    expect(within(reports).getAllByRole("link")).toHaveLength(1);
});

test("a report that is being written cannot be opened yet", async () => {
    const [, lesson] = history;
    setLessons([{ ...lesson, stage: "analysis", state: "completed" }]);
    await open("/parent/reports");
    expect(await screen.findByText("Отчёт ещё готовится")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /14 декабря/ })).not.toBeInTheDocument();
});

test("a lesson without a report is in the list but cannot be opened", async () => {
    setLessons(history);
    await open();
    const reports = await screen.findByRole("region", { name: "Отчёты по урокам" });
    await within(reports).findByRole("link", { name: "Путешествия 14 декабря" });
    expect(readList(reports)).toEqual([
        "Урок обрабатывается16 декабря",
        "Путешествия14 декабря",
        "Путешествия11 декабря",
    ]);
    expect(within(reports).getAllByRole("link")).toHaveLength(2);
});

test("a phone shows the lessons on the main page until the first report is ready", async () => {
    setLessons(history.slice(0, 1));
    await open();
    const lesson = await screen.findByText("Урок обрабатывается");
    await waitFor(() => expect(lesson.closest(".hidden")).toBeNull());
});

test("a phone has the lessons in their own tab when there is a report", async () => {
    setLessons(history);
    await open();
    await screen.findByRole("region", { name: /Последний/ });
    expect(screen.getByText("Урок обрабатывается").closest(".hidden")).not.toBeNull();
});

test("the main page has four lessons, the other ones are with all the reports", async () => {
    const lessons = ["16", "14", "11", "09", "07"].map((day) => ({
        date: "2026-12-" + day,
        topics: [],
    }));
    setLessons(lessons);
    await open();
    expect(
        await screen.findByRole("region", { name: "Последний урок · 16 декабря" })
    ).toBeInTheDocument();
    const reports = screen.getByRole("region", { name: "Отчёты по урокам" });
    expect(within(reports).getAllByRole("listitem")).toHaveLength(4);
    expect(screen.queryByRole("region", { name: "Как идут темы" })).not.toBeInTheDocument();

    fireEvent.click(within(reports).getByRole("link", { name: "Все отчёты" }));
    expect(
        await screen.findByRole("heading", { name: "Отчёты по урокам · Айгерим" })
    ).toBeInTheDocument();
    const all = await screen.findByRole("list", { name: "Отчёты по урокам · Айгерим" });
    expect(within(all).getAllByRole("listitem")).toHaveLength(5);
});

test.each(["home", "reports"])("a child without lessons has no reports yet, %s", async (page) => {
    setLessons([]);
    await open("/parent/" + page);
    expect(await screen.findByRole("heading", { name: "Пока нет уроков" })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: /Отчёты/ })).not.toBeInTheDocument();
});

test("a parent without children sees whom to ask", async () => {
    server.use(http.get(`${API_URL}/students`, () => HttpResponse.json([])));
    await open();
    expect(
        await screen.findByRole("heading", { name: "Пока нет данных о ребёнке" })
    ).toBeInTheDocument();
});

test.each(["students", "lessons", "lessons/:id/report"])(
    "the page can be loaded again after an error, %s",
    async (path) => {
        setLessons(history.slice(1));
        server.use(
            http.get(`${API_URL}/${path}`, () => new HttpResponse(null, { status: 503 }), {
                once: true,
            })
        );
        await open("/parent/home");
        fireEvent.click(await screen.findByRole("button", { name: "Повторить" }));
        expect(
            await screen.findByRole("region", { name: "Последний урок · 14 декабря" })
        ).toBeInTheDocument();
        await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    }
);

test("a parent reads no professional words", async () => {
    await open();
    await screen.findByRole("region", { name: /Последний/ });
    expect(document.body).not.toHaveTextContent(/индекс|диаризаци|транскрипт|LLM|WER/i);
});
