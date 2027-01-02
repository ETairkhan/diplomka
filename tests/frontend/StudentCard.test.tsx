import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { API_URL, login } from "@/api/client";
import { renderAt, server, startServer } from "./helpers";

startServer();

const english = {
    id: "1",
    enrollment_id: "1-1",
    name: "Английский язык",
    teaching_language: "en",
};
const math = { id: "2", enrollment_id: "1-2", name: "Математика", teaching_language: "ru" };

const student = {
    id: "1",
    full_name: "Айгерим Садыкова",
    birth_date: "2012-05-14",
    subjects: [english],
    consent_status: { processing: "given", training: "given" },
};

type Assessed = [title: string, index: number | null, file?: string];

type History = {
    date: string;
    student_id?: string;
    subject_id?: string;
    status?: string;
    topics: Assessed[];
}[];

const history: History = [
    { date: "2026-12-16", status: "queued", topics: [] },
    {
        date: "2026-12-14",
        topics: [
            ["Irregular verbs", 50],
            ["Present Perfect vs Past Simple", 0, "Unit 5, Grammar.pptx"],
            ["Questions", 100],
            ["Vocabulary", 100],
        ],
    },
    { date: "2026-12-12", student_id: "2", topics: [["Used to", 0]] },
    { date: "2026-12-11", topics: [["Present Perfect", 50]] },
    { date: "2026-12-07", topics: [["Past Simple", 100]] },
    {
        date: "2026-11-25",
        topics: [
            ["Irregular verbs", 50],
            ["Past Simple", 100],
            ["Present Perfect", 0],
            ["Present Perfect vs Past Simple", 100],
            ["Questions", 50],
        ],
    },
    { date: "2026-11-20", topics: [["Present Perfect vs Past Simple", 0]] },
];

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T09:00:00Z") });
    setLessons(history);
    // jsdom has no ResizeObserver, but the switch in the upload form measures itself with it.
    globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
    };
});

afterEach(() => {
    vi.useRealTimers();
});

function setStudent(changes = {}) {
    server.use(
        http.get(`${API_URL}/students`, () => HttpResponse.json([{ ...student, ...changes }]))
    );
}

function setLessons(lessons: History) {
    server.use(
        http.get(`${API_URL}/lessons`, () =>
            HttpResponse.json(
                lessons.map(
                    ({ date, student_id = "1", subject_id = "1", status = "completed" }) => ({
                        id: date,
                        enrollment_id: student_id + "-" + subject_id,
                        created_at: "2026-12-16T10:00:00Z",
                        student_id,
                        subject_id,
                        lesson_date: date,
                        language: "mixed",
                        status,
                    })
                )
            )
        ),
        http.get(`${API_URL}/lessons/:id/analysis`, ({ params }) =>
            HttpResponse.json({
                summary: "",
                outside_material: [],
                recommendations: [],
                topics: lessons
                    .find(({ date }) => date === params.id)!
                    .topics.map(([title, index, file]) => ({
                        topic_id: title,
                        title,
                        status: "learned",
                        model_status: "learned",
                        confirmed_at: null,
                        discussed: true,
                        reason: "",
                        repeated_explanations: 0,
                        index,
                        evidence: [null, file && { file, place: "slide 1" }].map((material) => ({
                            segment: 0,
                            start_ms: 0,
                            kind: "correct",
                            quote: "",
                            comment: "",
                            material: material ?? null,
                        })),
                    })),
            })
        )
    );
}

async function openCard(path = "/teacher/students/1") {
    await login("teacher@test.kz", "12345678");
    renderAt(path);
}

async function findRow(name: RegExp) {
    return within(await screen.findByRole("row", { name })).getAllByRole("cell");
}

test("the card opens from the list of students", async () => {
    await openCard("/teacher/students");
    fireEvent.click(await screen.findByRole("link", { name: "Айгерим Садыкова" }));
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Айгерим Садыкова");
    expect(screen.getByText("Согласие получено")).toBeInTheDocument();
    expect(screen.getByText("Английский язык · язык обучения: английский")).toBeInTheDocument();
    const path = within(screen.getByRole("navigation", { name: "Путь к странице" }));
    expect(path.getByRole("link", { name: "Ученики" })).toHaveAttribute(
        "href",
        "/teacher/students"
    );
    expect(await screen.findByRole("tab", { name: "Карта знаний" })).toHaveAttribute(
        "aria-selected",
        "true"
    );
});

test("the administrator has no access to the card", async () => {
    await login("admin@test.kz", "12345678");
    renderAt("/org/students");
    expect(await screen.findByText("Айгерим Садыкова")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Айгерим Садыкова" })).not.toBeInTheDocument();
});

test("the summary shows the average index, the weak topics and the last lesson", async () => {
    await openCard();
    const index = (await screen.findByText("Средний индекс")).parentElement;
    expect(index).toHaveTextContent("66 %+6 % за месяц");
    expect(screen.getAllByText("Не усвоено")[0].parentElement).toHaveTextContent(
        "1 темаPresent Perfect vs Past Simple"
    );
    expect(screen.getByText("Последний урок").parentElement).toHaveTextContent("14 декабря");
});

test("the map shows the latest index of every topic, the weakest first", async () => {
    await openCard();
    const table = await screen.findByRole("table", { name: "Карта знаний: Английский язык" });
    const rows = within(table).getAllByRole("row").slice(1);
    const cells = rows.map((row) =>
        within(row)
            .getAllByRole("cell")
            .map((cell) => cell.lastElementChild?.textContent ?? cell.textContent)
    );
    expect(cells.map(([, ...rest]) => rest)).toEqual([
        ["Не усвоено", "0 %", "снизилось", "14 декабря"],
        ["Требует закрепления", "50 %", "без изменений", "14 декабря"],
        ["Требует закрепления", "50 %", "выросло", "11 декабря"],
        ["Закреплено", "100 %", "выросло", "14 декабря"],
        ["Закреплено", "100 %", "Новая", "14 декабря"],
        ["Закреплено", "100 %", "без изменений", "7 декабря"],
    ]);
    expect(rows[0]).toHaveTextContent("Present Perfect vs Past Simple");
    expect(rows[5]).toHaveTextContent("Past Simple");
});

test.each([
    [49.9, "49 %", "Не усвоено", "text-status-red-text"],
    [50, "50 %", "Требует закрепления", "text-status-yellow-text"],
    [79.9, "79 %", "Требует закрепления", "text-status-yellow-text"],
    [80, "80 %", "Закреплено", "text-status-green-text"],
])("the index %d is shown as %s, %s", async (index, percent, status, color) => {
    setLessons([{ date: "2026-12-14", topics: [["Past Simple", index]] }]);
    await openCard();
    const cells = await findRow(/Past Simple/);
    expect(cells[1]).toHaveTextContent(status);
    expect(cells[1].firstElementChild).toHaveClass(color);
    expect(within(cells[2]).getByText(percent)).toHaveClass(color);
});

test("a topic that was not assessed keeps its earlier index", async () => {
    setLessons([
        {
            date: "2026-12-14",
            topics: [
                ["Past Simple", null],
                ["Used to", null],
            ],
        },
        { date: "2026-12-07", topics: [["Past Simple", 100]] },
    ]);
    await openCard();
    const cells = await findRow(/Past Simple/);
    expect(cells[2]).toHaveTextContent("100 %");
    expect(cells[4]).toHaveTextContent("7 декабря");
    expect(screen.queryByText("Used to")).not.toBeInTheDocument();
    expect(screen.getByText("0 тем")).toBeInTheDocument();
    expect(screen.queryByText(/за месяц/)).not.toBeInTheDocument();
});

test.each([
    [0, 100, "-100 % за месяц", "text-status-red-text"],
    [50, 50, "0 % за месяц", "text-muted-foreground"],
])("an index %d after %d is shown as %s", async (now, before, text, color) => {
    setLessons([
        { date: "2026-12-14", topics: [["Past Simple", now]] },
        { date: "2026-11-20", topics: [["Past Simple", before]] },
    ]);
    await openCard();
    expect(await screen.findByText(text)).toHaveClass(color);
});

test("every subject has its own map", async () => {
    setStudent({ subjects: [math, english] });
    setLessons([
        { date: "2026-12-14", topics: [["Past Simple", 100]] },
        { date: "2026-12-12", subject_id: "2", topics: [["Теорема Виета", 0]] },
    ]);
    await openCard();
    const map = await screen.findByRole("table", { name: "Карта знаний: Математика" });
    expect(map).toHaveTextContent("Теорема Виета");
    expect(map).not.toHaveTextContent("Past Simple");
    expect(
        screen.getByRole("table", { name: "Карта знаний: Английский язык" })
    ).toBeInTheDocument();
    expect(
        screen.getByText("Математика, Английский язык · язык обучения: русский, английский")
    ).toBeInTheDocument();
});

test("lessons of a former subject stay in the history but not on the map", async () => {
    setLessons([
        { date: "2026-12-14", subject_id: "2", topics: [["Теорема Виета", 0]] },
        { date: "2026-12-12", topics: [["Past Simple", 100]] },
    ]);
    await openCard();
    expect(await screen.findByRole("table")).not.toHaveTextContent("Теорема Виета");
    expect(screen.getByText("0 тем")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Уроки 2" })).toBeInTheDocument();
});

test("the history shows the topics, the materials and the links of every lesson", async () => {
    await openCard();
    fireEvent.mouseDown(await screen.findByRole("tab", { name: "Уроки 6" }));
    const lessons = await screen.findAllByRole("listitem");
    expect(lessons).toHaveLength(6);
    expect(lessons[0]).toHaveTextContent("Урок 16 декабря");
    expect(lessons[0]).toHaveTextContent(/Загружено.*этап 1 из 7/);
    expect(within(lessons[0]).queryByRole("link")).not.toBeInTheDocument();

    const done = within(lessons[1]);
    expect(done.getByText("смешанный")).toBeInTheDocument();
    expect(await done.findByText("1 не усвоено")).toBeInTheDocument();
    expect(done.getByText("1 частично")).toBeInTheDocument();
    expect(done.getByText("2 усвоено")).toBeInTheDocument();
    expect(done.getByText("Unit 5, Grammar.pptx")).toBeInTheDocument();
    expect(done.getByRole("link", { name: "Отчёт, урок 14 декабря" })).toHaveAttribute(
        "href",
        "/teacher/lessons/2026-12-14"
    );
    fireEvent.click(done.getByRole("link", { name: "Транскрипт, урок 14 декабря" }));
    expect(await screen.findByRole("heading", { name: "Транскрипт" })).toBeInTheDocument();
});

test("a file is named once, and a lesson without assessed topics says so", async () => {
    setStudent({ subjects: [math, english] });
    setLessons([
        { date: "2026-12-14", topics: [["Past Simple", null]] },
        {
            date: "2026-12-12",
            subject_id: "2",
            topics: [
                ["Неравенства", 50, "Алгебра.pdf"],
                ["Теорема Виета", 50, "Алгебра.pdf"],
                ["Квадратный корень", 50, "Unit 1.pdf"],
            ],
        },
    ]);
    await openCard("/teacher/students/1?tab=lessons");
    expect(await screen.findByText("Темы не оценены")).toBeInTheDocument();
    const [first, second] = screen.getAllByRole("listitem");
    expect(first).toHaveTextContent("Урок 14 декабря");
    expect(second).toHaveTextContent("Математика · смешанный");
    expect(within(second).getByText("Алгебра.pdf, Unit 1.pdf")).toBeInTheDocument();
});

test("a new student has neither a map nor lessons", async () => {
    setLessons([]);
    await openCard();
    expect(await screen.findByText("Карты знаний пока нет")).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Уроки 0" }));
    expect(await screen.findByText("Пока нет уроков")).toBeInTheDocument();
});

test("a recording is uploaded for this student", async () => {
    await openCard();
    await screen.findByRole("heading", { level: 1 });
    fireEvent.click(
        within(screen.getByRole("main")).getByRole("link", { name: /Загрузить запись/ })
    );
    const chosen = await screen.findByRole("combobox", { name: "Ученик" });
    expect(chosen).toHaveTextContent("Айгерим Садыкова");
    expect(screen.getByRole("combobox", { name: "Предмет" })).toHaveDisplayValue("Английский язык");
});

test.each([
    ["missing", "2012-05-14", "Нет согласия", /родитель ещё не дал согласие/],
    ["missing", "2001-05-14", "Нет согласия", /ученик ещё не дал согласие/],
    ["revoked", "2012-05-14", "Согласие отозвано", /Нельзя загрузить: согласие отозвали/],
])("with a %s consent nothing can be uploaded", async (processing, birth_date, badge, reason) => {
    setStudent({ birth_date, consent_status: { processing, training: "missing" } });
    await openCard();
    expect(await screen.findByText(badge)).toBeInTheDocument();
    const main = within(screen.getByRole("main"));
    expect(main.getByText(reason)).toBeInTheDocument();
    expect(main.queryByRole("link", { name: /Загрузить запись/ })).not.toBeInTheDocument();
});

test("a student without a consent is not chosen by the address", async () => {
    await openCard("/teacher/upload?student=6");
    expect(await screen.findByRole("combobox", { name: "Ученик" })).toHaveTextContent(
        "Выберите ученика"
    );
});

test("the map stays on the page while a new result is loading", async () => {
    let finish = () => {};
    const loading = new Promise<void>((resolve) => (finish = resolve));
    const requested = vi.fn();
    const lesson = { date: "2026-12-16", topics: [["Used to", 100]] as Assessed[] };
    setLessons([{ ...lesson, status: "processing" }, ...history.slice(1)]);
    // Timers that are already fake ignore new settings.
    vi.useRealTimers();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await openCard();
    await screen.findByRole("table");

    setLessons([lesson, ...history.slice(1)]);
    server.use(
        http.get(`${API_URL}/lessons/2026-12-16/analysis`, async () => {
            requested();
            await loading;
        })
    );
    await act(() => vi.advanceTimersByTimeAsync(5000));
    await waitFor(() => expect(requested).toHaveBeenCalled());
    expect(screen.getByRole("table")).not.toHaveTextContent("Used to");
    finish();
    expect(await screen.findByText("Used to")).toBeInTheDocument();
});

test("if a lesson result does not load the teacher can try again", async () => {
    server.use(
        http.get(
            `${API_URL}/lessons/2026-12-14/analysis`,
            () => new HttpResponse(null, { status: 503 }),
            {
                once: true,
            }
        )
    );
    await openCard();
    fireEvent.click(await screen.findByRole("button", { name: "Повторить" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
});

test("a lesson result that does not load leaves the history available", async () => {
    server.use(
        http.get(
            `${API_URL}/lessons/2026-12-14/analysis`,
            () => new HttpResponse(null, { status: 500 })
        )
    );
    await openCard("/teacher/students/1?tab=lessons");
    expect(await screen.findByRole("button", { name: "Повторить" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Отчёт, урок 11 декабря" })).toBeInTheDocument();
});

test("an unknown student leads back to the list", async () => {
    await openCard("/teacher/students/100");
    expect(await screen.findByRole("heading", { name: "Ученики" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("tab")).not.toBeInTheDocument());
});
