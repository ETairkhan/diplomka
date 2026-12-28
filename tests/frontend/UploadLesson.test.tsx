import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { API_URL, login } from "@/api/client";
import upload from "@/api/upload";
import { renderAt, server, startServer } from "./helpers";

vi.mock("@/api/upload", () => ({ default: vi.fn() }));
vi.mock("@/pages/upload/readDuration", () => ({ default: vi.fn().mockResolvedValue(3720) }));

startServer();

const SIZE = 1.4 * 1024 ** 3;

let finish: (response: Response) => void;
let sendProgress: (percent: number) => void;

beforeAll(() => {
    // jsdom has no layout, but the list of students and the switch ask for it.
    Element.prototype.scrollIntoView = vi.fn();
    globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
    };
});

beforeEach(() => {
    vi.mocked(upload)
        .mockReset()
        .mockImplementation(
            (_url, init, onProgress) =>
                new Promise((resolve, reject) => {
                    finish = resolve;
                    sendProgress = (percent) => act(() => onProgress(percent));
                    init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
                })
        );
});

afterEach(() => {
    vi.useRealTimers();
});

function button(name: string) {
    return screen.getByRole("button", { name });
}

async function openPage() {
    await login("teacher@test.kz", "12345678");
    renderAt("/teacher/upload");
}

async function fillForm() {
    fireEvent.keyDown(await screen.findByRole("combobox", { name: "Ученик" }), { key: "Enter" });
    fireEvent.keyDown(screen.getByRole("option", { name: /Айгерим/ }), { key: "Enter" });
    const file = new File(["video"], "lesson-14-03.mp4");
    Object.defineProperty(file, "size", { value: SIZE });
    fireEvent.change(screen.getByLabelText("Выбрать файл"), { target: { files: [file] } });
    await screen.findByText("lesson-14-03.mp4");
}

async function send() {
    const calls = vi.mocked(upload).mock.calls.length;
    fireEvent.click(button("Загрузить и обработать"));
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(calls + 1));
}

function leavePage() {
    return window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
}

function failWith(path: string, status: number, code: string, once = false) {
    const error = { code, message: "", request_id: "1" };
    server.use(http.post(API_URL + path, () => HttpResponse.json({ error }, { status }), { once }));
}

test("a recording goes to the storage, and then the lessons open", async () => {
    let body: unknown;
    server.events.on("request:start", async ({ request }) => {
        if (request.method === "POST" && request.url.endsWith("/lessons")) {
            body = await request.clone().json();
        }
    });
    await openPage();
    await fillForm();
    fireEvent.change(screen.getByLabelText("Дата урока"), { target: { value: "2026-03-14" } });
    fireEvent.click(screen.getByRole("radio", { name: /Английский/ }));
    fireEvent.click(screen.getByRole("switch", { name: "Очистка звука от шума" }));
    await send();
    server.events.removeAllListeners();

    expect(body).toEqual({
        enrollment_id: "1-1",
        lesson_date: "2026-03-14",
        language: "en",
        denoise_enabled: false,
        file_name: "lesson-14-03.mp4",
        file_size: SIZE,
    });
    const [url, init] = vi.mocked(upload).mock.calls[0];
    expect(url).toMatch(/^http:\/\/localhost:9000\//);
    expect(init).toMatchObject({ method: "PUT", headers: { "Content-Type": "video/mp4" } });
    expect(init.credentials).toBeUndefined();

    finish(new Response());
    expect(await screen.findByRole("heading", { name: "Уроки" })).toBeInTheDocument();
    const lesson = screen
        .getAllByRole("listitem")
        .find((item) => item.textContent?.includes("14 марта"));
    expect(lesson).toHaveTextContent("Айгерим Садыкова");
    expect(lesson).toHaveTextContent("Загружено");
});

test("the progress is shown, and the form is locked until the end", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await openPage();
    await fillForm();
    await send();
    expect(leavePage()).toBe(false);
    expect(screen.getByLabelText("Дата урока")).toBeDisabled();
    // Without its own mark the list of students still opens with the mouse.
    expect(screen.getByRole("combobox", { name: "Ученик" })).toHaveAttribute("data-disabled");
    expect(screen.queryByRole("button", { name: /Убрать файл/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Не закрывайте вкладку/)).toBeInTheDocument();
    const steps = within(screen.getByRole("region", { name: "Что будет дальше" }));
    expect(steps.getAllByRole("listitem")[0]).toHaveAttribute("aria-current", "step");

    vi.setSystemTime(Date.now() + 4 * 60_000);
    sendProgress(64);
    expect(screen.getByRole("progressbar", { name: "Загружаем…" })).toHaveAttribute("value", "64");
    expect(screen.getByText("64 %")).toBeInTheDocument();
    expect(screen.getByText(/^Загружено .* из/).textContent?.replace(/\s/g, " ")).toBe(
        "Загружено 917,5 МБ из 1,4 ГБ · осталось около 3 минут"
    );

    sendProgress(100);
    expect(screen.queryByText(/осталось/)).not.toBeInTheDocument();
    expect(button("Отменить загрузку")).toBeDisabled();
    finish(new Response());
    await screen.findByRole("heading", { name: "Уроки" });
    expect(leavePage()).toBe(true);
});

test("a cancelled upload leaves the form filled in", async () => {
    await openPage();
    await fillForm();
    await send();
    sendProgress(10);
    fireEvent.click(button("Отменить загрузку"));
    expect(vi.mocked(upload).mock.calls[0][1].signal?.aborted).toBe(true);
    const remove = { name: "Убрать файл lesson-14-03.mp4" };
    expect(await screen.findByRole("button", remove)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Ученик" })).toHaveTextContent("Айгерим");
    await waitFor(() => expect(leavePage()).toBe(true));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await send();
    expect(screen.getByRole("progressbar")).toHaveAttribute("value", "0");
    finish(new Response());
    expect(await screen.findByRole("heading", { name: "Уроки" })).toBeInTheDocument();
});

test("an empty form is not sent and says what is missing", async () => {
    await login("teacher@test.kz", "12345678");
    renderAt("/teacher/upload");
    const student = await screen.findByRole("combobox", { name: "Ученик" });
    fireEvent.click(button("Загрузить и обработать"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Выберите запись урока");
    expect(screen.getAllByText("Заполните это поле")).toHaveLength(2);
    expect(student).toHaveFocus();
    expect(student).toBeInvalid();
    expect(upload).not.toHaveBeenCalled();

    fireEvent.keyDown(student, { key: "Enter" });
    fireEvent.keyDown(screen.getByRole("option", { name: /Айгерим/ }), { key: "Enter" });
    await waitFor(() => expect(screen.queryByText("Заполните это поле")).not.toBeInTheDocument());
});

test.each([
    [403, "consent_required", /Согласие на обработку записей отозвали/],
    [404, "not_found", /Занятия по этому предмету уже завершены/],
    [503, "service_unavailable", /Ошибка сервера/],
])("an answer %d before the upload is explained", async (status, code, message) => {
    await openPage();
    await fillForm();
    failWith("/lessons", status, code);
    fireEvent.click(button("Загрузить и обработать"));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(upload).not.toHaveBeenCalled();
    expect(button("Убрать файл lesson-14-03.mp4")).toBeInTheDocument();
});

test("a revoked consent is no longer shown as given", async () => {
    await openPage();
    await fillForm();
    failWith("/lessons", 403, "consent_required");
    const students = (await (await fetch(`${API_URL}/students`)).json()) as object[];
    server.use(
        http.get(`${API_URL}/students`, () =>
            HttpResponse.json(
                students.map((student) => ({
                    ...student,
                    consent_status: { processing: "revoked", training: "missing" },
                }))
            )
        )
    );
    fireEvent.click(button("Загрузить и обработать"));
    await waitFor(() =>
        expect(screen.queryByText("Согласие на обработку записей получено")).not.toBeInTheDocument()
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/отозвали/);
});

test.each([
    ["a lost connection", () => Promise.reject(new TypeError("Network request failed"))],
    ["a refusal of the storage", () => Promise.resolve(new Response(null, { status: 403 }))],
])("after %s the same recording can be sent again", async (_case, answer) => {
    await openPage();
    await fillForm();
    vi.mocked(upload).mockImplementationOnce(answer);
    await send();
    expect(await screen.findByRole("alert")).toHaveTextContent(/Файл не загрузился/);

    await send();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    finish(new Response());
    expect(await screen.findByRole("heading", { name: "Уроки" })).toBeInTheDocument();
});

test("a short failure after the upload does not lose the recording", async () => {
    await openPage();
    await fillForm();
    failWith("/lessons/:id/upload-complete", 503, "service_unavailable", true);
    await send();
    finish(new Response());
    const heading = await screen.findByRole("heading", { name: "Уроки" }, { timeout: 3000 });
    expect(heading).toBeInTheDocument();
    expect(upload).toHaveBeenCalledOnce();
});

test("a lesson that failed to start is restarted from the list", async () => {
    await openPage();
    await fillForm();
    failWith("/lessons/:id/upload-complete", 409, "upload_unavailable");
    await send();
    finish(new Response());
    expect(await screen.findByRole("heading", { name: "Уроки" })).toBeInTheDocument();
});

test("a consent revoked during the upload is explained at once", async () => {
    await openPage();
    await fillForm();
    failWith("/lessons/:id/upload-complete", 403, "consent_required");
    await send();
    finish(new Response());
    expect(await screen.findByRole("alert")).toHaveTextContent(/отозвали/);
});

test("the upload goes on while the teacher looks at other pages", async () => {
    let completed = false;
    server.events.on("request:start", ({ request }) => {
        completed ||= request.url.endsWith("/upload-complete");
    });
    await openPage();
    await fillForm();
    await send();
    fireEvent.click(screen.getAllByRole("link", { name: "Ученики" })[0]);
    expect(await screen.findByRole("heading", { name: "Ученики" })).toBeInTheDocument();
    expect(leavePage()).toBe(false);

    finish(new Response());
    await waitFor(() => expect(leavePage()).toBe(true));
    server.events.removeAllListeners();
    expect(completed).toBe(true);
    expect(screen.getByRole("heading", { name: "Ученики" })).toBeInTheDocument();
});

test("the end of one upload does not let the tab close during another", async () => {
    await openPage();
    await fillForm();
    await send();
    const finishFirst = finish;
    fireEvent.click(screen.getAllByRole("link", { name: "Ученики" })[0]);
    await screen.findByRole("heading", { name: "Ученики" });
    fireEvent.click(screen.getAllByRole("link", { name: "Загрузить запись" })[0]);
    await fillForm();
    await send();

    const completed = vi.fn();
    server.events.on("response:mocked", ({ request }) => {
        if (request.url.endsWith("/upload-complete")) {
            completed();
        }
    });
    finishFirst(new Response());
    await waitFor(() => expect(completed).toHaveBeenCalledOnce());
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(leavePage()).toBe(false);

    finish(new Response());
    await waitFor(() => expect(leavePage()).toBe(true));
    server.events.removeAllListeners();
});

test("a subject without an enrollment is not sent under its name", async () => {
    server.use(
        http.get(`${API_URL}/students`, () =>
            HttpResponse.json([
                {
                    id: "1",
                    full_name: "Айгерим Садыкова",
                    birth_date: "2012-05-14",
                    subjects: [{ id: "1", name: "Английский язык", teaching_language: "en" }],
                    consent_status: { processing: "given", training: "given" },
                },
            ])
        )
    );
    await openPage();
    const createLesson = vi.fn();
    server.events.on("request:start", ({ request }) => {
        if (request.method === "POST") {
            createLesson();
        }
    });
    await fillForm();
    const subject = screen.getByRole("combobox", { name: "Предмет" });
    fireEvent.change(subject, { target: { value: "Английский язык" } });
    fireEvent.click(button("Загрузить и обработать"));
    expect(await screen.findByText("Заполните это поле")).toBeInTheDocument();
    server.events.removeAllListeners();
    expect(createLesson).not.toHaveBeenCalled();
});

test("the form can be left without an upload", async () => {
    await openPage();
    await fillForm();
    fireEvent.click(screen.getByRole("link", { name: "Отмена" }));
    expect(await screen.findByRole("heading", { name: "Уроки" })).toBeInTheDocument();
    expect(upload).not.toHaveBeenCalled();
});

test("nothing is sent when the upload is cancelled at the very start", async () => {
    let answer = () => {};
    const waiting = new Promise<void>((resolve) => {
        answer = resolve;
    });
    await openPage();
    await fillForm();
    server.use(http.post(`${API_URL}/lessons`, () => waiting));
    fireEvent.click(button("Загрузить и обработать"));
    fireEvent.click(await screen.findByRole("button", { name: "Отменить загрузку" }));
    const submit = { name: "Загрузить и обработать" };
    expect(await screen.findByRole("button", submit)).toBeInTheDocument();

    answer();
    await waitFor(() => expect(leavePage()).toBe(true));
    expect(upload).not.toHaveBeenCalled();
});
