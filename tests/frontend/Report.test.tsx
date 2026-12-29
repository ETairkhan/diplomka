import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { API_URL, login } from "@/api/client";
import { renderAt, server, startServer } from "./helpers";

startServer();

const lesson = {
    id: "4",
    student_id: "1",
    subject_id: "1",
    lesson_date: "2026-12-14",
    language: "mixed",
    status: "completed",
};

const mistake = {
    segment: 12,
    start_ms: 760_000,
    kind: "mistake",
    quote: "I have been to Almaty last summer",
    comment: "Здесь нужно Past Simple",
    material: { file: "Grammar.pptx", place: "slide 6" },
};

function createTopic(title: string, status: string, fields = {}) {
    return {
        topic_id: title,
        title,
        status,
        model_status: status,
        confirmed_at: null,
        discussed: true,
        reason: "",
        repeated_explanations: 0,
        evidence: [],
        index: { learned: 100, partly_learned: 50, not_learned: 0 }[status] ?? null,
        ...fields,
    };
}

const analysis = {
    summary: "Говорили о путешествиях.",
    outside_material: [
        { start_ms: 3_150_000, title: "Articles a / an / the", comment: "Разобрали два примера" },
    ],
    recommendations: ["Разобрать примеры с last summer", "Повторить неправильные глаголы"],
    topics: [
        createTopic("Irregular verbs", "partly_learned", { repeated_explanations: 3 }),
        createTopic("Present Perfect", "not_learned", {
            reason: "Ученик путает времена.",
            evidence: [mistake],
        }),
        createTopic("Questions", "learned", { confirmed_at: "2026-12-15T10:00:00Z" }),
        createTopic("Used to", "not_assessed", { discussed: false }),
    ],
};

beforeEach(() => setReport());

afterEach(() => {
    vi.useRealTimers();
});

function setReport(changes = {}, lessonChanges = {}) {
    server.use(
        http.get(`${API_URL}/lessons`, () => HttpResponse.json([{ ...lesson, ...lessonChanges }])),
        http.get(`${API_URL}/lessons/4/analysis`, () =>
            HttpResponse.json({ ...analysis, ...changes })
        )
    );
}

async function openReport(id = "4") {
    await login("teacher@test.kz", "12345678");
    renderAt("/teacher/lessons/" + id);
}

async function findTopic(title: string) {
    return within((await screen.findByRole("heading", { name: title })).closest("li")!);
}

test("the report says whose lesson it is", async () => {
    await openReport();
    expect(
        await screen.findByRole("heading", { name: "Английский язык · 14 декабря" })
    ).toBeInTheDocument();
    expect(screen.getByText("Айгерим Садыкова · язык урока: смешанный")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Путь к странице" })).toHaveTextContent(
        "Уроки/Айгерим Садыкова, 14 декабря"
    );
    expect(screen.getByRole("link", { name: "Транскрипт" })).toHaveAttribute(
        "href",
        "/teacher/lessons/4/transcript"
    );
});

test("the topics start with the hardest one", async () => {
    await openReport();
    await findTopic("Present Perfect");
    expect(screen.getAllByRole("heading", { level: 3 }).map((title) => title.textContent)).toEqual([
        "Present Perfect",
        "Irregular verbs",
        "Questions",
    ]);
});

test("a topic shows the status, the index and the reason", async () => {
    await openReport();
    const topic = await findTopic("Present Perfect");
    expect(topic.getByText("Не усвоено")).toBeInTheDocument();
    expect(topic.getByText("0 %")).toBeInTheDocument();
    expect(topic.getByText("Ученик путает времена.")).toBeInTheDocument();
    expect(topic.getByText("Повторных объяснений не было")).toBeInTheDocument();

    const verbs = await findTopic("Irregular verbs");
    expect(verbs.getByText("Частично")).toBeInTheDocument();
    expect(verbs.getByText("Повторных объяснений: 3")).toBeInTheDocument();
});

test("a piece of evidence has the quote, the time and the place in the material", async () => {
    await openReport();
    const topic = await findTopic("Present Perfect");
    expect(topic.getByText("Ошибка")).toBeInTheDocument();
    expect(topic.getByText("«I have been to Almaty last summer»")).toBeInTheDocument();
    expect(topic.getByText("Здесь нужно Past Simple")).toBeInTheDocument();
    expect(topic.getByText("12:40")).toBeInTheDocument();
    expect(topic.getByText("Grammar.pptx, слайд 6")).toBeInTheDocument();
});

test.each([
    ["page 14", 65_000, "Grammar.pptx, с. 14", "01:05"],
    ["section 3", 3_725_900, "Grammar.pptx, раздел 3", "1:02:05"],
    ["cell 7", 0, "Grammar.pptx, cell 7", "00:00"],
])("the place «%s» and the time are readable", async (place, start_ms, material, time) => {
    const evidence = [{ ...mistake, start_ms, material: { file: "Grammar.pptx", place } }];
    setReport({ topics: [createTopic("Present Perfect", "not_learned", { evidence })] });
    await openReport();
    const topic = await findTopic("Present Perfect");
    expect(topic.getByText(material)).toBeInTheDocument();
    expect(topic.getByText(time)).toBeInTheDocument();
});

test("a topic without an assessment has no index", async () => {
    setReport({ topics: [createTopic("Present Perfect", "not_assessed")] });
    await openReport();
    const topic = await findTopic("Present Perfect");
    expect(topic.getByText("Не оценено")).toBeInTheDocument();
    expect(topic.queryByText(/%/)).not.toBeInTheDocument();
});

test("only the topics of this lesson wait for the teacher", async () => {
    await openReport();
    expect(await screen.findByText("Проверено 1 из 3")).toBeInTheDocument();
    expect(screen.getByText("Не обсуждали на уроке: Used to")).toBeInTheDocument();
});

test("a topic checked earlier opens on request", async () => {
    setReport({
        topics: [
            createTopic("Questions", "learned", {
                confirmed_at: "2026-12-15T10:00:00Z",
                reason: "Отвечает уверенно.",
            }),
        ],
    });
    await openReport();
    const topic = await findTopic("Questions");
    expect(topic.getByText("Подтверждено вами")).toBeInTheDocument();
    expect(topic.queryByText("Отвечает уверенно.")).not.toBeInTheDocument();

    const button = topic.getByRole("button", { name: "Подробнее о теме «Questions»" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(topic.getByText("Отвечает уверенно.")).toBeInTheDocument();
    expect(topic.getByText("Подтверждено вами")).toBeInTheDocument();
});

test("a changed status keeps the opinion of the system", async () => {
    setReport({
        topics: [
            createTopic("Questions", "learned", {
                model_status: "partly_learned",
                confirmed_at: "2026-12-15T10:00:00Z",
            }),
        ],
    });
    await openReport();
    const topic = await findTopic("Questions");
    expect(topic.getByText("Усвоено")).toBeInTheDocument();
    expect(topic.getByText("Изменено вами · система: частично")).toBeInTheDocument();
});

test("the notes have the summary, the plan and what was outside the material", async () => {
    await openReport();
    expect(await screen.findByText("Говорили о путешествиях.")).toBeInTheDocument();
    expect(screen.getByText("Повторить неправильные глаголы")).toBeInTheDocument();

    const outside = within(
        screen.getByRole("heading", { name: "Вне материала" }).closest("section")!
    );
    expect(outside.getByText("В индекс не входит")).toBeInTheDocument();
    expect(outside.getByText("Articles a / an / the")).toBeInTheDocument();
    expect(outside.getByText("52:30")).toBeInTheDocument();
    expect(outside.getByText("Разобрали два примера")).toBeInTheDocument();
});

test("there is no empty block when everything was in the material", async () => {
    setReport({ outside_material: [] });
    await openReport();
    await findTopic("Present Perfect");
    expect(screen.queryByText("Вне материала")).not.toBeInTheDocument();
});

test("a report without topics still has the notes", async () => {
    setReport({ topics: [] });
    await openReport();
    expect(await screen.findByText("В отчёте нет тем")).toBeInTheDocument();
    expect(screen.queryByText(/Проверено/)).not.toBeInTheDocument();
    expect(screen.getByText("Говорили о путешествиях.")).toBeInTheDocument();
});

test("the report appears when the lesson is processed", async () => {
    setReport({}, { status: "processing", processing_stage: "report_generation" });
    server.use(
        http.get(`${API_URL}/lessons/4/analysis`, () => new HttpResponse(null, { status: 404 }))
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await openReport();
    expect(await screen.findByText("Отчёт ещё готовится")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Транскрипт" })).not.toBeInTheDocument();

    setReport();
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(await screen.findByText("Говорили о путешествиях.")).toBeInTheDocument();
});

test("a failed lesson explains why there is no report", async () => {
    setReport({}, { status: "failed" });
    await openReport();
    expect(await screen.findByText("Отчёта нет")).toBeInTheDocument();
});

test.each(["lessons", "students", "lessons/4/analysis"])(
    "if %s does not load the teacher can try again",
    async (path) => {
        server.use(
            http.get(`${API_URL}/${path}`, () => new HttpResponse(null, { status: 503 }), {
                once: true,
            })
        );
        await openReport();
        fireEvent.click(await screen.findByRole("button", { name: "Повторить" }));
        expect(await screen.findByText("Говорили о путешествиях.")).toBeInTheDocument();
    }
);

test("the report of a student who has left opens too", async () => {
    setReport({}, { student_id: "100" });
    await openReport();
    expect(await screen.findByRole("heading", { name: "Урок · 14 декабря" })).toBeInTheDocument();
    expect(screen.getByText("Бывший ученик · язык урока: смешанный")).toBeInTheDocument();
});

test("an unknown lesson leads back to the list", async () => {
    await openReport("100");
    expect(await screen.findByRole("heading", { name: "Уроки" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Загрузка…")).not.toBeInTheDocument());
});
