import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, test } from "vitest";
import { API_URL, login } from "@/api/client";
import { renderAt, server, startServer } from "./helpers";

startServer();

const english = {
    id: "1",
    enrollment_id: "1-1",
    name: "Английский язык",
    teaching_language: "en",
    teacher_name: "Алия Нурланова",
};
const math = { id: "2", enrollment_id: "1-2", name: "Математика", teaching_language: "ru" };

type History = {
    date: string;
    subject_id?: string;
    status?: string;
    topics?: [title: string, index: number | null, advice?: string][];
}[];

const history: History = [
    { date: "2026-12-16", status: "processing" },
    {
        date: "2026-12-14",
        topics: [
            ["Irregular verbs", 50, "Повтори формы: go — went — gone."],
            ["Past Simple", 0, "Если есть yesterday, нужен Past Simple."],
            ["Questions", 100],
            ["Used to", null],
        ],
    },
    {
        date: "2026-12-07",
        topics: [
            ["Past Simple", 100, "Старый совет"],
            ["Vocabulary", 80],
        ],
    },
];

function setSubjects(...subjects: object[]) {
    const student = {
        id: "1",
        full_name: "Айгерим Садыкова",
        birth_date: "2012-05-14",
        subjects,
        consent_status: { processing: "given", training: "given" },
    };
    server.use(http.get(`${API_URL}/students`, () => HttpResponse.json([student])));
}

function setLessons(lessons: History) {
    server.use(
        http.get(`${API_URL}/lessons`, () =>
            HttpResponse.json(
                lessons.map(({ date, subject_id = "1", status = "completed" }) => ({
                    id: date,
                    student_id: "1",
                    subject_id,
                    lesson_date: date,
                    language: "mixed",
                    status,
                }))
            )
        ),
        http.get(`${API_URL}/lessons/:id/report`, ({ params }) =>
            HttpResponse.json({
                title: "Путешествия",
                summary: "Говорили о поездках.",
                duration_ms: 3_734_000,
                topics: lessons
                    .find(({ date }) => date === params.id)!
                    .topics!.map(([title, index, advice = ""]) => ({
                        topic_id: title,
                        title,
                        index,
                        advice,
                    })),
            })
        )
    );
}

async function openLessons(lessons = history) {
    setLessons(lessons);
    await login("student@test.kz", "12345678");
    renderAt("/student");
}

function findSection(name: string) {
    return screen.findByRole("region", { name });
}

function getCard(name: string) {
    return screen.getByRole("heading", { name }).closest("li")!;
}

test("a student sees only their own lessons", async () => {
    await login("student@test.kz", "12345678");
    renderAt("/student");
    expect(await screen.findByRole("heading", { name: "Привет, Айгерим!" })).toBeInTheDocument();
    expect(screen.getByText("Английский язык · преподаватель Алия Нурланова")).toBeInTheDocument();
    expect(await findSection("Что повторить")).toHaveTextContent("нужен Past Simple");
    expect(screen.getByRole("list", { name: "Мои уроки" }).children).toHaveLength(5);
});

test("the topics to review start with the hardest one and have the latest advice", async () => {
    await openLessons();
    const review = await findSection("Что повторить");
    const [first, second, ...others] = within(review).getAllByRole("listitem");
    expect(first).toHaveTextContent("Past SimpleНужно повторитьЕсли есть yesterday");
    expect(second).toHaveTextContent("Irregular verbsПочти получилосьПовтори формы");
    expect(others).toEqual([]);

    fireEvent.click(within(review).getByRole("link", { name: "Вся карта знаний" }));
    expect(await screen.findByRole("heading", { name: "Карта знаний" })).toBeInTheDocument();
});

test("only the five hardest topics are listed, the others are on the map", async () => {
    const topics = [40, 0, 10, 60, 20, 30].map((index): [string, number] => [
        "Тема " + index,
        index,
    ]);
    await openLessons([{ date: "2026-12-14", topics }]);
    const review = await findSection("Что повторить");
    const items = within(review).getAllByRole("listitem");
    expect(items).toHaveLength(5);
    expect(items[4]).toHaveTextContent("Тема 40");
    expect(review).toHaveTextContent("есть ещё 1 тема, которую стоит повторить");
});

test("the summary counts every topic once, by the latest lesson", async () => {
    await openLessons();
    const summary = await findSection("Мои темы");
    expect(summary).toHaveTextContent("2 из 4 получаются");
    expect(
        within(summary)
            .getAllByRole("listitem")
            .map((item) => item.textContent)
    ).toEqual(["Получается2", "Почти получилось1", "Нужно повторить1"]);
});

test("there is nothing to review when every topic is learned", async () => {
    await openLessons([{ date: "2026-12-14", topics: [["Past Simple", 100]] }]);
    expect(await findSection("Что повторить")).toHaveTextContent("Повторять пока нечего");
    expect(await findSection("Мои темы")).toHaveTextContent("1 из 1 получается");
    expect(getCard("Путешествия")).not.toHaveTextContent("повторить");
});

test("a lesson shows what it was about and opens the report", async () => {
    await openLessons(history.slice(0, 2));
    await findSection("Что повторить");
    const card = getCard("Путешествия");
    expect(card).toHaveTextContent("14 декабря · 62 мин");
    expect(card).toHaveTextContent("Говорили о поездках.");
    expect(card).toHaveTextContent("2 повторить1 получилось");

    fireEvent.click(
        within(card).getByRole("link", { name: "Открыть отчёт, Путешествия, 14 декабря" })
    );
    expect(await screen.findByRole("heading", { name: "Отчёт" })).toBeInTheDocument();
});

test.each([
    ["queued", "Урок обрабатывается", "Обычно это занимает до 30 минут"],
    ["processing", "Урок обрабатывается", "Обычно это занимает до 30 минут"],
    ["uploaded", "Ждём запись урока", "Отчёт появится"],
    ["failed", "Отчёта пока нет", "Преподаватель"],
])("a lesson without a report has no button, %s", async (status, title, text) => {
    await openLessons([{ date: "2026-12-16", status }]);
    await screen.findByRole("heading", { name: title });
    expect(getCard(title)).toHaveTextContent("16 декабря");
    expect(getCard(title)).toHaveTextContent(text);
    expect(screen.queryByRole("link", { name: /Открыть отчёт/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Мои темы" })).not.toBeInTheDocument();
});

test("a student without lessons is told where the reports will be", async () => {
    await openLessons([]);
    expect(await screen.findByRole("heading", { name: "Пока нет уроков" })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Мои уроки" })).not.toBeInTheDocument();
});

test("a former subject stays in the lessons only", async () => {
    setSubjects(math);
    await openLessons([
        { date: "2026-12-14", topics: [["Past Simple", 0]] },
        { date: "2026-12-12", subject_id: "2", topics: [["Неравенства", 100]] },
    ]);
    expect(await findSection("Мои темы")).toHaveTextContent("1 из 1 получается");
    expect(screen.getByText("Математика")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Мои уроки" }).children).toHaveLength(2);
});

test("with several subjects every lesson has its own", async () => {
    setSubjects(english, math);
    await openLessons([
        { date: "2026-12-14", topics: [["Past Simple", 0]] },
        { date: "2026-12-12", subject_id: "2", status: "failed" },
    ]);
    await findSection("Что повторить");
    expect(getCard("Путешествия")).toHaveTextContent("14 декабря · Английский язык · 62 мин");
    expect(getCard("Путешествия")).not.toHaveTextContent("получилось");
    expect(getCard("Отчёта пока нет")).toHaveTextContent("12 декабря · Математика");
});

test("the lessons stay on the page when the reports are not loaded", async () => {
    setLessons(history);
    server.use(
        http.get(`${API_URL}/lessons/:id/report`, () => new HttpResponse(null, { status: 503 }), {
            once: true,
        })
    );
    await login("student@test.kz", "12345678");
    renderAt("/student");
    expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось загрузить");
    expect(getCard("Урок 14 декабря")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(await findSection("Что повторить")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("the lessons can be loaded again after an error", async () => {
    setLessons(history);
    server.use(
        http.get(`${API_URL}/lessons`, () => new HttpResponse(null, { status: 503 }), {
            once: true,
        })
    );
    await login("student@test.kz", "12345678");
    renderAt("/student");
    fireEvent.click(await screen.findByRole("button", { name: "Повторить" }));
    await waitFor(() => expect(getCard("Урок обрабатывается")).toBeInTheDocument());
});
