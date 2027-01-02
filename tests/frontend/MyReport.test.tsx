import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { API_URL, login } from "@/api/client";
import { renderAt, server, startServer } from "./helpers";
import { english, math, setLessons, setSubjects } from "./studentHistory";
import type { History } from "./studentHistory";

startServer();

beforeEach(() => {
    setRecording(HttpResponse.json({ url: "https://storage.test/lesson" }));
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

const lesson: History[number] = {
    date: "2026-12-14",
    topics: [
        ["Irregular verbs", 50, "Повтори формы: go — went — gone."],
        ["Past Simple", 0, "Если есть yesterday, нужен Past Simple."],
        ["Questions", 100, "Задай три вопроса другу."],
        ["Used to", null],
    ],
};

async function openReport(change: Partial<History[number]> = {}) {
    setLessons([{ ...lesson, ...change }]);
    await login("student@test.kz", "12345678");
    renderAt("/student/lessons/2026-12-14");
}

function setRecording(answer: HttpResponse<object | null>) {
    server.use(http.get(`${API_URL}/lessons/:id/audio`, () => answer.clone()));
}

function readList(name: string) {
    return within(screen.getByRole("region", { name }))
        .getAllByRole("listitem")
        .map((item) => item.textContent);
}

test("a student opens the report from the list of lessons", async () => {
    await login("student@test.kz", "12345678");
    renderAt("/student");
    fireEvent.click(await screen.findByRole("link", { name: /^Открыть отчёт, Путешествия/ }));
    expect(
        await screen.findByRole("heading", { name: "Английский язык · 14 декабря" })
    ).toBeInTheDocument();
    const summary = await screen.findByRole("region", { name: "Коротко об уроке" });
    expect(summary).toHaveTextContent("Путешествия и прошедшее времяГоворили о поездках");
    expect(screen.getByText("Преподаватель Алия Нурланова · 62 мин")).toBeInTheDocument();

    const path = screen.getByRole("navigation", { name: "Путь к странице" });
    fireEvent.click(within(path).getByRole("link", { name: "Мои уроки" }));
    expect(await screen.findByRole("heading", { name: "Привет, Айгерим!" })).toBeInTheDocument();
});

test("the report tells what went well and what to review", async () => {
    await openReport();
    await screen.findByRole("region", { name: "Коротко об уроке" });
    expect(readList("Что получилось")).toEqual(["QuestionsЗадай три вопроса другу."]);
    expect(readList("Что стоит повторить")).toEqual([
        "Past SimpleЕсли есть yesterday, нужен Past Simple.",
        "Irregular verbsПовтори формы: go — went — gone.",
    ]);
    expect(readList("Темы урока")).toEqual([
        "QuestionsПолучается",
        "Irregular verbsПочти получилось",
        "Past SimpleНужно повторить",
    ]);
    expect(document.body).not.toHaveTextContent("Used to");
});

test("a student listens to the recording without the text of the lesson", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const askForText = vi.fn(() => new HttpResponse(null, { status: 403 }));
    server.use(http.get(`${API_URL}/lessons/:id/transcript`, askForText));
    await openReport();
    fireEvent.click(await screen.findByRole("button", { name: "Слушать запись" }));
    expect(play).toHaveBeenCalledOnce();
    const audio = document.querySelector("audio")!;
    expect(audio).toHaveAttribute("src", "https://storage.test/lesson");

    const position = screen.getByRole("slider", { name: "Место в записи" });
    fireEvent.change(position, { target: { value: "900000" } });
    expect(audio.currentTime).toBe(900);
    expect(position).toHaveAttribute("aria-valuetext", "15:00 из 1:02:14");
    expect(askForText).not.toHaveBeenCalled();
});

test.each([
    [404, "Записи урока больше нет."],
    [403, "Запись закрыта: нет согласия на обработку."],
])("the report can be read without the recording, %i", async (status, text) => {
    setRecording(new HttpResponse(null, { status }));
    await openReport();
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Коротко об уроке" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Повторить" })).not.toBeInTheDocument();
});

test.each([
    [0, "Что стоит повторить", "Что получилось"],
    [100, "Что получилось", "Что стоит повторить"],
])("there are no empty groups of topics, %i", async (index, shown, hidden) => {
    await openReport({ topics: [["Past Simple", index]] });
    expect(await screen.findByRole("region", { name: shown })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: hidden })).not.toBeInTheDocument();
});

test("a lesson without assessed topics has only the summary", async () => {
    await openReport({ topics: [["Used to", null]] });
    expect(await screen.findByRole("region", { name: "Коротко об уроке" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Темы урока" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /^Что/ })).not.toBeInTheDocument();
});

test("the knowledge map opens with the subject of the lesson", async () => {
    setSubjects(english, math);
    await openReport({ subject_id: "2" });
    expect(
        await screen.findByRole("heading", { name: "Математика · 14 декабря" })
    ).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("link", { name: "Открыть карту знаний" }));
    expect(await screen.findByRole("combobox", { name: "Предмет" })).toHaveValue("2");
});

test("the teacher is the one who gives this lesson", async () => {
    setSubjects({ ...english, enrollment_id: "1-9", teacher_name: "Ерлан Касымов" }, english);
    await openReport();
    expect(await screen.findByText("Преподаватель Алия Нурланова · 62 мин")).toBeInTheDocument();
});

test("a lesson of a former subject can still be read", async () => {
    setSubjects(math);
    await openReport();
    expect(await screen.findByRole("heading", { name: "Урок · 14 декабря" })).toBeInTheDocument();
    expect(await screen.findByText("62 мин")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Коротко об уроке" })).toBeInTheDocument();
});

test.each(["queued", "processing"])(
    "the report appears on the open page when it is written, %s",
    async (state) => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        await openReport({ stage: "report_generation", state });
        expect(
            await screen.findByRole("heading", { name: "Отчёт ещё готовится" })
        ).toBeInTheDocument();

        setLessons([{ ...lesson, stage: "report_generation", state: "completed" }]);
        await act(() => vi.advanceTimersByTimeAsync(5000));
        expect(await screen.findByRole("region", { name: "Коротко об уроке" })).toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: /готовится/ })).not.toBeInTheDocument();
    }
);

test.each(["/student/lessons", "/student/lessons/2026-12-14"])(
    "a report that is saved a moment after its status is not lost, %s",
    async (path) => {
        setLessons([{ ...lesson, stage: "report_generation", state: "completed" }]);
        server.use(
            http.get(
                `${API_URL}/lessons/:id/report`,
                () => new HttpResponse(null, { status: 404 }),
                {
                    once: true,
                }
            )
        );
        await login("student@test.kz", "12345678");
        renderAt(path);
        expect(await screen.findByText("Путешествия", {}, { timeout: 3000 })).toBeInTheDocument();
        expect(screen.queryByText("Отчёта нет")).not.toBeInTheDocument();
    }
);

test.each([
    ["uploaded", "Ждём запись урока"],
    ["processing", "Урок обрабатывается"],
    ["failed", "Отчёта пока нет"],
])("a lesson that is not ready explains it, %s", async (status, title) => {
    await openReport({ status });
    expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.getByText("Преподаватель Алия Нурланова")).toBeInTheDocument();
});

test("a report that was not written is not waited for", async () => {
    await openReport({ stage: "report_generation", state: "failed" });
    expect(await screen.findByRole("heading", { name: "Отчёта нет" })).toBeInTheDocument();
    expect(screen.queryByText("Загрузка…")).not.toBeInTheDocument();
});

test("a report that was never ordered is not waited for", async () => {
    const created_at = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    await openReport({ stage: "analysis", state: "completed", created_at });
    expect(await screen.findByRole("heading", { name: "Отчёта нет" })).toBeInTheDocument();
});

test("the report of somebody else cannot be opened", async () => {
    await login("student@test.kz", "12345678");
    renderAt("/student/lessons/5");
    expect(
        await screen.findByRole("heading", { name: "Нет доступа к отчёту" })
    ).toBeInTheDocument();
    expect(screen.queryByText(/Мадина|directions/)).not.toBeInTheDocument();
    const path = screen.getByRole("navigation", { name: "Путь к странице" });
    expect(within(path).getByRole("link", { name: "Мои уроки" })).toBeInTheDocument();
});

test.each(["students", "lessons", "lessons/:id/report"])(
    "the report can be loaded again after an error, %s",
    async (path) => {
        setLessons([lesson]);
        server.use(
            http.get(`${API_URL}/${path}`, () => new HttpResponse(null, { status: 503 }), {
                once: true,
            })
        );
        await login("student@test.kz", "12345678");
        renderAt("/student/lessons/2026-12-14");
        fireEvent.click(await screen.findByRole("button", { name: "Повторить" }));
        expect(await screen.findByRole("region", { name: "Коротко об уроке" })).toBeInTheDocument();
        await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    }
);
