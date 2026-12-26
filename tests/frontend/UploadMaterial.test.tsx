import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { onlineManager } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, test, vi } from "vitest";
import { API_URL, login } from "@/api/client";
import upload from "@/api/upload";
import { renderAt, server, startServer } from "./helpers";

vi.mock("@/api/upload", () => ({ default: vi.fn() }));

startServer();

const saved = {
    id: "9",
    subject_id: "1",
    file_name: "Unit 7 — Health.pdf",
    size_bytes: 3_774_874,
    status: "processing",
    created_at: new Date().toISOString(),
};

let files: object[] = [];

beforeEach(() => {
    files = [];
    vi.mocked(upload).mockReset();
    server.use(http.get(`${API_URL}/subjects/1/materials`, () => HttpResponse.json(files)));
});

function createFile(name = "Unit 7 — Health.pdf", size = 3_774_874) {
    const file = new File(["%PDF-"], name);
    Object.defineProperty(file, "size", { value: size });
    return file;
}

function answerWith(status: number) {
    vi.mocked(upload).mockResolvedValue(new Response("{}", { status }));
}

async function openPage() {
    await login("teacher@test.kz", "12345678");
    renderAt("/teacher/subjects/1");
    return screen.findByLabelText("Выбрать файл");
}

async function choose(file: File) {
    fireEvent.change(await openPage(), { target: { files: [file] } });
}

test("a chosen file shows its progress and then waits for its topics", async () => {
    let finish = () => {};
    vi.mocked(upload).mockImplementation((_url, _init, onProgress) => {
        onProgress(40);
        return new Promise((resolve) => {
            finish = () => resolve(new Response(JSON.stringify(saved), { status: 201 }));
        });
    });
    const input = await openPage();
    fireEvent.click(screen.getByRole("radio", { name: "Русский" }));
    fireEvent.change(input, { target: { files: [createFile()] } });

    const row = within(await screen.findByRole("row", { name: /Unit 7 — Health.pdf/ }));
    expect(row.getByRole("progressbar")).toHaveAttribute("value", "40");
    expect(row.getByText("40 %")).toBeInTheDocument();
    expect(row.getAllByRole("cell")[3]).toHaveTextContent("Сейчас");
    expect(input).toBeDisabled();

    const [url, init] = vi.mocked(upload).mock.calls[0];
    const form = init.body as FormData;
    expect(url).toBe(`${API_URL}/subjects/1/materials`);
    expect((form.get("file") as File).name).toBe("Unit 7 — Health.pdf");
    expect(form.get("teaching_language")).toBe("ru");

    files = [saved];
    act(finish);
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
    const status = screen.getByRole("row", { name: /Unit 7/ });
    expect(within(status).getAllByRole("cell")[4]).toHaveTextContent("Извлекаем текст и темы…");
    expect(input).toBeEnabled();
});

test("a file can be dropped", async () => {
    answerWith(201);
    await openPage();
    const isLeftToBrowser = fireEvent.drop(screen.getByText(/Перетащите файл сюда/), {
        dataTransfer: { files: [createFile("notes.md")] },
    });
    expect(isLeftToBrowser).toBe(false);
    await waitFor(() => expect(upload).toHaveBeenCalledOnce());
});

test.each([
    ["photo.png", 2048, /формат не подходит/],
    ["README", 2048, /формат не подходит/],
    ["book.pdf", 20 * 1024 * 1024 + 1, /больше 20 МБ/],
    ["empty.txt", 0, /Файл пустой/],
])("%s of %d bytes is not sent and the reason is shown", async (name, size, reason) => {
    await choose(createFile(name, size));
    expect(await screen.findByRole("alert")).toHaveTextContent(reason);
    expect(upload).not.toHaveBeenCalled();
});

test("a file of exactly 20 MB is sent", async () => {
    answerWith(201);
    await choose(createFile("BOOK.PDF", 20 * 1024 * 1024));
    await waitFor(() => expect(upload).toHaveBeenCalledOnce());
});

test("several files at once are not sent", async () => {
    await openPage();
    fireEvent.drop(screen.getByText(/Перетащите файл сюда/), {
        dataTransfer: { files: [createFile("a.pdf"), createFile("b.pdf")] },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("по одному");
    expect(upload).not.toHaveBeenCalled();
});

test.each([
    [415, /не совпадает с его форматом/],
    [503, /Ошибка сервера/],
])("the answer %d is explained and the file can be sent again", async (status, reason) => {
    answerWith(status);
    const file = createFile();
    await choose(file);
    expect(await screen.findByRole("alert")).toHaveTextContent(reason);

    answerWith(201);
    fireEvent.change(screen.getByLabelText("Выбрать файл"), { target: { files: [file] } });
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(upload).toHaveBeenCalledTimes(2);
});

test("a file that the server kept after an error is in the list", async () => {
    vi.mocked(upload).mockImplementation(async () => {
        files = [{ ...saved, status: "failed" }];
        return new Response("{}", { status: 503 });
    });
    await choose(createFile());
    expect((await screen.findAllByText("Не удалось обработать")).length).toBeGreaterThan(0);
});

test("the progress stays with its own subject", async () => {
    vi.mocked(upload).mockReturnValue(new Promise(() => {}));
    await choose(createFile());
    expect(await screen.findByRole("progressbar")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: /Математика/ }));
    expect(await screen.findByRole("row", { name: /Алгебра/ })).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.getByText("Загружаем «Unit 7 — Health.pdf»")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: /Английский язык/ }));
    expect(await screen.findByRole("progressbar")).toBeInTheDocument();
});

test("the topics appear without a page refresh", async () => {
    files = [saved];
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
        await openPage();
        await screen.findByRole("row", { name: /Unit 7/ });
        files = [{ ...saved, id: "3", status: "ready" }];
        await act(() => vi.advanceTimersByTimeAsync(5000));
        const row = await screen.findByRole("row", { name: /Unit 7/ });
        expect(within(row).getAllByRole("cell")[4]).toHaveTextContent("3 новые темы ждут");
    } finally {
        vi.useRealTimers();
    }
});

test("without a connection the teacher sees an error", async () => {
    vi.mocked(upload).mockRejectedValue(new TypeError("Network request failed"));
    const input = await openPage();
    onlineManager.setOnline(false);
    try {
        fireEvent.change(input, { target: { files: [createFile()] } });
        expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    } finally {
        onlineManager.setOnline(true);
    }
});

test("the error does not wait for the list", async () => {
    answerWith(503);
    const input = await openPage();
    await screen.findByText("Пока нет файлов");
    server.use(http.get(`${API_URL}/subjects/1/materials`, () => new Promise<never>(() => {})));
    fireEvent.change(input, { target: { files: [createFile()] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сервера");
});

const food = { ...saved, id: "3", file_name: "Unit 6 — Food.docx", status: "ready" };

async function openReplacement() {
    fireEvent.click(await screen.findByRole("button", { name: "Заменить «Unit 6 — Food.docx»" }));
    return within(await screen.findByRole("dialog"));
}

test("a file is replaced from its own row", async () => {
    let finish = () => {};
    vi.mocked(upload).mockImplementation((_url, _init, onProgress) => {
        onProgress(40);
        return new Promise((resolve) => {
            finish = () => resolve(new Response(JSON.stringify(saved), { status: 201 }));
        });
    });
    files = [food];
    await openPage();
    const dialog = await openReplacement();
    fireEvent.click(dialog.getByRole("radio", { name: "Русский" }));
    fireEvent.change(dialog.getByLabelText("Выбрать файл"), { target: { files: [createFile()] } });

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const row = within(screen.getByRole("row", { name: /Unit 6 — Food.docx/ }));
    expect(row.getByRole("progressbar")).toHaveAttribute("value", "40");
    expect(row.getAllByRole("cell")[4]).toHaveTextContent("Загружаем…");
    expect(screen.getAllByRole("row")).toHaveLength(2);

    const [url, init] = vi.mocked(upload).mock.calls[0];
    const form = init.body as FormData;
    expect(url).toBe(`${API_URL}/materials/3`);
    expect(init.method).toBe("PUT");
    expect((form.get("file") as File).name).toBe("Unit 7 — Health.pdf");
    expect(form.get("teaching_language")).toBe("ru");

    files = [saved, { ...food, status: "replaced" }];
    act(finish);
    expect(await screen.findByRole("row", { name: /Unit 7 — Health.pdf/ })).toBeInTheDocument();
    expect(screen.queryByRole("row", { name: /Unit 6/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
});

test("a wrong file does not close the replacement window", async () => {
    files = [food];
    await openPage();
    const dialog = await openReplacement();
    fireEvent.change(dialog.getByLabelText("Выбрать файл"), {
        target: { files: [createFile("photo.png")] },
    });
    expect(await dialog.findByRole("alert")).toHaveTextContent("формат не подходит");
    expect(upload).not.toHaveBeenCalled();
});

test("a failed replacement is explained next to the file", async () => {
    answerWith(415);
    files = [food, { ...food, id: "1", file_name: "Unit 5 — Travel.pdf" }];
    await openPage();
    const dialog = await openReplacement();
    fireEvent.change(dialog.getByLabelText("Выбрать файл"), { target: { files: [createFile()] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("не совпадает с его форматом");
    const row = within(screen.getByRole("row", { name: /Unit 6 — Food.docx/ }));
    expect(row.getByRole("alert")).toBeInTheDocument();
    expect(row.getAllByRole("cell")[4]).toHaveTextContent("3 новые темы ждут");
});

test("a replacement waits until another file is sent", async () => {
    vi.mocked(upload).mockReturnValue(new Promise(() => {}));
    files = [food];
    fireEvent.change(await openPage(), { target: { files: [createFile()] } });
    expect(await screen.findByRole("row", { name: /Unit 7/ })).toBeInTheDocument();
    const dialog = await openReplacement();
    expect(dialog.getByText("Загружаем «Unit 7 — Health.pdf»")).toBeInTheDocument();
    expect(dialog.getByLabelText("Выбрать файл")).toBeDisabled();
});

test("the language in the window does not change the language on the page", async () => {
    answerWith(201);
    files = [food];
    const input = await openPage();
    const dialog = await openReplacement();
    fireEvent.click(dialog.getByRole("radio", { name: "Русский" }));
    fireEvent.change(dialog.getByLabelText("Выбрать файл"), { target: { files: [createFile()] } });
    await waitFor(() => expect(input).toBeEnabled());
    expect(screen.getByRole("radio", { name: "Английский" })).toBeChecked();

    fireEvent.change(input, { target: { files: [createFile("notes.md")] } });
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
    const languages = vi
        .mocked(upload)
        .mock.calls.map(([, init]) => (init.body as FormData).get("teaching_language"));
    expect(languages).toEqual(["ru", "en"]);
});

test("a failure is shown even when the replaced file is already gone", async () => {
    files = [food];
    await openPage();
    vi.mocked(upload).mockImplementation(async () => {
        files = [saved];
        return new Response("{}", { status: 404 });
    });
    const dialog = await openReplacement();
    fireEvent.change(dialog.getByLabelText("Выбрать файл"), { target: { files: [createFile()] } });
    expect(await screen.findByRole("row", { name: /Unit 7/ })).toBeInTheDocument();
    expect(screen.queryByRole("row", { name: /Unit 6/ })).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Ошибка сервера");
});
