import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { beforeEach, expect, test, vi } from "vitest";
import { API_URL, login } from "@/api/client";
import { renderAt, server, startServer } from "./helpers";

startServer();

function createLesson(id: string, student_id: string, status: string, fields = {}) {
    return {
        id,
        enrollment_id: student_id + "-1",
        created_at: "2026-12-16T10:00:00Z",
        student_id,
        subject_id: "1",
        lesson_date: "2026-12-1" + id,
        language: "mixed",
        status,
        ...fields,
    };
}

function inStage(processing_stage: string, processing_state = "processing") {
    return { processing_stage, processing_state };
}

let lessons: ReturnType<typeof createLesson>[] = [];

beforeEach(() => {
    lessons = [
        createLesson("6", "1", "processing", inStage("analysis")),
        createLesson("5", "2", "failed", {
            ...inStage("transcription", "failed"),
            language: "en",
            error_message: "в записи не найдена речь",
        }),
        createLesson("4", "3", "completed", {
            ...inStage("report_generation", "completed"),
            subject_id: "2",
            language: "ru",
        }),
    ];
    server.use(http.get(`${API_URL}/lessons`, () => HttpResponse.json(lessons)));
});

async function openPage() {
    await login("teacher@test.kz", "12345678");
    renderAt("/teacher/lessons");
}

function lessonOf(name: string) {
    return screen.getByText(name).closest("li")!;
}

test("a lesson shows the student, the date, the language and the status", async () => {
    await openPage();
    expect(await screen.findByRole("heading", { name: "Уроки" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);

    const done = within(lessonOf("Тимур Садыков"));
    expect(done.getByText("Математика")).toBeInTheDocument();
    expect(done.getByText("14 декабря")).toBeInTheDocument();
    expect(done.getByText("Русский")).toBeInTheDocument();
    expect(done.getByText("Готово")).toBeInTheDocument();
    expect(done.queryByText(/этап/)).not.toBeInTheDocument();

    expect(lessonOf("Айгерим Садыкова")).toHaveTextContent("Анализ · этап 5 из 7");
    expect(lessonOf("Даурен Ахметов")).toHaveTextContent(
        "Ошибка на этапе «Распознавание»: в записи не найдена речь"
    );
});

test.each([
    ["queued", inStage("audio_preparation", "queued"), "Загружено · этап 1 из 7"],
    ["processing", inStage("audio_preparation"), "Очистка звука · этап 2 из 7"],
    ["processing", inStage("denoise_vad"), "Очистка звука · этап 2 из 7"],
    ["processing", inStage("transcription", "retrying"), "Распознавание · этап 3 из 7"],
    ["processing", inStage("diarization"), "Разделение голосов · этап 4 из 7"],
    ["queued", inStage("report_generation", "queued"), "Отчёты · этап 6 из 7"],
])("a lesson with the status %s and the stage %o", async (status, stage, text) => {
    lessons = [createLesson("6", "1", status, stage)];
    await openPage();
    await screen.findByRole("heading", { name: "Уроки" });
    expect(lessonOf("Айгерим Садыкова")).toHaveTextContent(text);
    expect(screen.getByRole("tab", { name: /В обработке/ })).toHaveTextContent("1");
});

test("a lesson whose file has not arrived is not in progress", async () => {
    lessons = [createLesson("6", "1", "uploaded")];
    await openPage();
    await screen.findByRole("heading", { name: "Уроки" });
    expect(lessonOf("Айгерим Садыкова")).toHaveTextContent("Ожидает файл · этап 1 из 7");
    expect(screen.getByRole("tab", { name: /В обработке/ })).toHaveTextContent("0");
});

test("an error without a reason still names the stage", async () => {
    lessons = [
        createLesson("5", "2", "failed", {
            ...inStage("audio_preparation", "failed"),
            error_message: null,
        }),
    ];
    await openPage();
    expect(await screen.findByText("Ошибка на этапе «Очистка звука»")).toBeInTheDocument();
});

test("the tabs count and filter the lessons", async () => {
    await openPage();
    expect(await screen.findByRole("tab", { name: /^Все/ })).toHaveTextContent("3");
    fireEvent.mouseDown(screen.getByRole("tab", { name: /Ошибка/ }));
    expect(screen.getAllByRole("listitem")).toEqual([lessonOf("Даурен Ахметов")]);
    fireEvent.mouseDown(screen.getByRole("tab", { name: /Готово/ }));
    expect(screen.getAllByRole("listitem")).toEqual([lessonOf("Тимур Садыков")]);
    fireEvent.mouseDown(screen.getByRole("tab", { name: /В обработке/ }));
    expect(screen.getAllByRole("listitem")).toEqual([lessonOf("Айгерим Садыкова")]);
});

test("an empty tab says so", async () => {
    lessons = [createLesson("4", "3", "completed")];
    await openPage();
    fireEvent.mouseDown(await screen.findByRole("tab", { name: /Ошибка/ }));
    expect(screen.getByText("Здесь пока нет уроков")).toBeInTheDocument();
});

test("the status changes without a page reload and then the requests stop", async () => {
    let requests = 0;
    server.use(
        http.get(`${API_URL}/lessons`, () => {
            requests += 1;
            return HttpResponse.json(lessons);
        })
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
        await openPage();
        expect(await screen.findByText(/этап 5 из 7/)).toBeInTheDocument();
        lessons = lessons.map((lesson) => ({
            ...lesson,
            status: "completed",
            processing_stage: "report_generation",
            processing_state: "completed",
        }));
        await act(() => vi.advanceTimersByTimeAsync(5000));
        await waitFor(() =>
            expect(screen.getByRole("tab", { name: /Готово/ })).toHaveTextContent("3")
        );
        await act(() => vi.advanceTimersByTimeAsync(20000));
        expect(requests).toBe(2);
    } finally {
        vi.useRealTimers();
    }
});

test("a lesson of a student who has left keeps its place", async () => {
    lessons = [createLesson("4", "404", "completed")];
    await openPage();
    expect(await screen.findByText("Бывший ученик")).toBeInTheDocument();
});

test("a teacher without lessons is told how to get them", async () => {
    lessons = [];
    await openPage();
    expect(await screen.findByText("Пока нет уроков")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(
        within(screen.getByRole("main")).getByRole("link", { name: "Загрузить запись" })
    ).toHaveAttribute("href", "/teacher/upload");
});

test.each(["lessons", "students"])(
    "if the %s do not load the teacher can try again",
    async (list) => {
        server.use(
            http.get(`${API_URL}/${list}`, () => new HttpResponse(null, { status: 503 }), {
                once: true,
            })
        );
        await openPage();
        fireEvent.click(await screen.findByRole("button", { name: "Повторить" }));
        expect(await screen.findByText("Даурен Ахметов")).toBeInTheDocument();
    }
);

function restart(result: () => Response | Promise<Response>) {
    const sent: string[] = [];
    server.use(
        http.post<{ id: string }>(`${API_URL}/lessons/:id/retry`, ({ params }) => {
            sent.push(params.id);
            return result();
        })
    );
    return sent;
}

function queueAgain() {
    lessons = lessons.map((lesson) =>
        lesson.status === "failed"
            ? { ...lesson, status: "queued", ...inStage("audio_preparation", "queued") }
            : lesson
    );
}

const retryName = "Перезапустить: Даурен Ахметов, 15 декабря";

test("only a processed lesson has a report", async () => {
    await openPage();
    await screen.findByRole("heading", { name: "Уроки" });
    expect(screen.getAllByRole("link", { name: /^Открыть отчёт/ })).toHaveLength(1);
    expect(
        screen.getByRole("link", { name: "Открыть отчёт, Тимур Садыков, 14 декабря" })
    ).toHaveAttribute("href", "/teacher/lessons/4");
});

test("only a failed lesson can be restarted", async () => {
    const sent = restart(async () => {
        queueAgain();
        await delay(50);
        return HttpResponse.json({}, { status: 202 });
    });
    await openPage();
    const button = await screen.findByRole("button", { name: retryName });
    expect(screen.getAllByRole("button", { name: /Перезапустить/ })).toEqual([button]);
    fireEvent.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    expect(await screen.findByText(/этап 1 из 7/)).toBeInTheDocument();
    expect(sent).toEqual(["5"]);
    expect(screen.queryByRole("button", { name: /Перезапустить/ })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Ошибка/ })).toHaveTextContent("0");
});

test("the keyboard stays in the list when the restarted lesson leaves it", async () => {
    restart(() => {
        queueAgain();
        return HttpResponse.json({}, { status: 202 });
    });
    await openPage();
    fireEvent.mouseDown(await screen.findByRole("tab", { name: /Ошибка/ }));
    const button = screen.getByRole("button", { name: retryName });
    button.focus();
    fireEvent.click(button);
    const empty = await screen.findByText("Здесь пока нет уроков");
    expect(screen.getByRole("tabpanel")).toContainElement(empty);
    expect(screen.getByRole("tabpanel")).toContainElement(document.activeElement as HTMLElement);
});

test.each([
    [403, "Нет согласия на обработку записей. Перезапустить можно, когда его дадут"],
    [404, "Запись уже удалена с сервера. Загрузите её заново"],
    [503, "Ошибка сервера. Попробуйте ещё раз"],
])("the answer %d to a restart is explained", async (status, text) => {
    restart(() => new HttpResponse(null, { status }));
    await openPage();
    const button = await screen.findByRole("button", { name: retryName });
    fireEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(lessonOf("Даурен Ахметов")).toContainElement(screen.getByRole("alert"));
    expect(button).toBeEnabled();
});

test("a lesson that is already restarted in another tab is not an error", async () => {
    restart(() => {
        queueAgain();
        return new HttpResponse(null, { status: 409 });
    });
    await openPage();
    fireEvent.click(await screen.findByRole("button", { name: retryName }));
    expect(await screen.findByText(/этап 1 из 7/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("after a failed restart the lesson shows the new reason", async () => {
    restart(() => {
        lessons = lessons.map((lesson) =>
            lesson.status === "failed"
                ? {
                      ...lesson,
                      ...inStage("audio_preparation", "failed"),
                      error_message: "очередь недоступна",
                  }
                : lesson
        );
        return new HttpResponse(null, { status: 503 });
    });
    await openPage();
    fireEvent.click(await screen.findByRole("button", { name: retryName }));
    expect(
        await screen.findByText("Ошибка на этапе «Очистка звука»: очередь недоступна")
    ).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сервера");
});
