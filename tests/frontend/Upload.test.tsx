import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { API_URL, login } from "@/api/client";
import readDuration from "@/pages/upload/readDuration";
import { renderAt, server, startServer } from "./helpers";

vi.mock("@/pages/upload/readDuration", () => ({ default: vi.fn() }));

startServer();

const GIGABYTE = 1024 ** 3;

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
    vi.mocked(readDuration).mockResolvedValue(62 * 60);
});

function createFile(name = "lesson-14-03.mp4", size = 1.4 * GIGABYTE) {
    const file = new File(["video"], name);
    Object.defineProperty(file, "size", { value: size });
    return file;
}

async function openPage() {
    await login("teacher@test.kz", "12345678");
    renderAt("/teacher/upload");
    return screen.findByRole("combobox", { name: "Ученик" });
}

async function openStudents() {
    fireEvent.keyDown(await openPage(), { key: "Enter" });
}

async function chooseStudent(name: RegExp) {
    await openStudents();
    fireEvent.keyDown(screen.getByRole("option", { name }), { key: "Enter" });
}

async function chooseFiles(...files: File[]) {
    await openPage();
    fireEvent.change(screen.getByLabelText("Выбрать файл"), { target: { files } });
}

test("the page leads back to the lessons and explains what happens next", async () => {
    await openPage();
    expect(screen.getByRole("heading", { name: "Загрузка записи урока" })).toBeInTheDocument();
    const path = screen.getByRole("navigation", { name: "Путь к странице" });
    expect(within(path).getByRole("link", { name: "Уроки" })).toHaveAttribute(
        "href",
        "/teacher/lessons"
    );

    const next = within(screen.getByRole("region", { name: "Что будет дальше" }));
    expect(next.getAllByRole("listitem")).toHaveLength(7);
    expect(next.getAllByRole("listitem")[3]).toHaveTextContent(
        "Разделение голосовКто говорит: преподаватель или ученик"
    );
    expect(next.getByText(/Аудио хранится 30 дней/)).toBeInTheDocument();
});

test("a student without consent cannot be chosen, and the reason is shown", async () => {
    await openStudents();
    expect(screen.getByRole("option", { name: /Айгерим Садыкова/ })).not.toHaveAttribute(
        "aria-disabled"
    );
    const blocked = screen.getByRole("option", { name: /Самал Тулегенова/ });
    expect(blocked).toHaveAttribute("aria-disabled", "true");
    expect(blocked).toHaveTextContent("Нельзя загрузить: родитель ещё не дал согласие");
    expect(blocked).toHaveTextContent("Нет согласия");
});

test("the reason depends on who gives the consent and whether it was revoked", async () => {
    server.use(
        http.get(`${API_URL}/students`, () =>
            HttpResponse.json([
                {
                    id: "7",
                    full_name: "Ержан Омаров",
                    birth_date: "2001-03-04",
                    subjects: [],
                    consent_status: { processing: "missing", training: "missing" },
                },
                {
                    id: "8",
                    full_name: "Асель Омарова",
                    birth_date: "2012-03-04",
                    subjects: [],
                    consent_status: { processing: "revoked", training: "missing" },
                },
            ])
        )
    );
    await openStudents();
    expect(screen.getByRole("option", { name: /Ержан Омаров/ })).toHaveTextContent(
        "Нельзя загрузить: ученик ещё не дал согласие"
    );
    const revoked = screen.getByRole("option", { name: /Асель Омарова/ });
    expect(revoked).toHaveTextContent("Нельзя загрузить: согласие отозвали");
    expect(revoked).toHaveTextContent("Отозвано");
});

test("the only subject of a student is filled in", async () => {
    const student = await openPage();
    const subject = screen.getByRole("combobox", { name: "Предмет" });
    expect(subject).toBeDisabled();
    expect(screen.getByText(/Без согласия запись загрузить нельзя/)).toBeInTheDocument();

    fireEvent.keyDown(student, { key: "Enter" });
    fireEvent.keyDown(screen.getByRole("option", { name: /Айгерим/ }), { key: "Enter" });
    expect(student).toHaveTextContent("Айгерим Садыкова");
    expect(subject).toHaveDisplayValue("Английский язык");
    expect(screen.getByText("Согласие на обработку записей получено")).toBeInTheDocument();
    expect(screen.queryByText(/Без согласия запись/)).not.toBeInTheDocument();
});

test("a teacher chooses between several subjects of a student", async () => {
    await chooseStudent(/Арсен Беков/);
    const subject = screen.getByRole("combobox", { name: "Предмет" });
    expect(subject).toHaveDisplayValue("Выберите из списка");
    expect(within(subject).getAllByRole("option")).toHaveLength(3);
});

test("a lesson is from today, in a mixed language and with noise removal by default", async () => {
    await openPage();
    const now = new Date();
    const date = screen.getByLabelText("Дата урока");
    expect(new Date((date as HTMLInputElement).value).getDate()).toBe(now.getDate());
    expect(date).toHaveAttribute("max", (date as HTMLInputElement).value);
    expect(screen.getByRole("radio", { name: /Смешанный/ })).toBeChecked();
    expect(screen.getByRole("switch", { name: "Очистка звука от шума" })).toBeChecked();
});

test("a chosen recording can be removed", async () => {
    await chooseFiles(createFile());
    expect(await screen.findByText("lesson-14-03.mp4")).toBeInTheDocument();
    expect(screen.getByText(/^Видео ·/).textContent?.replace(/\s/g, " ")).toBe(
        "Видео · 1,4 ГБ · 62 минуты"
    );
    expect(screen.queryByLabelText("Выбрать файл")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Убрать файл lesson-14-03.mp4" }));
    expect(screen.queryByText("lesson-14-03.mp4")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Выбрать файл")).toBeInTheDocument();
});

test("a recording can be dropped, even if its duration is unknown", async () => {
    vi.mocked(readDuration).mockResolvedValue(undefined);
    await openPage();
    fireEvent.drop(screen.getByText(/Перетащите запись сюда/), {
        dataTransfer: { files: [createFile("urok.OGG", 5 * 1024 * 1024)] },
    });
    expect(await screen.findByText("urok.OGG")).toBeInTheDocument();
    expect(screen.getByText(/^Аудио ·/).textContent?.replace(/\s/g, " ")).toBe(
        "Аудио · 5 МБ · длительность неизвестна"
    );
});

test.each([
    ["a document", [createFile("lesson.pdf")], 60, /Такой формат не подходит/],
    ["an empty file", [createFile("lesson.mp3", 0)], 60, /Файл пустой/],
    ["a huge file", [createFile("lesson.mkv", 2 * GIGABYTE + 1)], 60, /больше 2 ГБ/],
    ["a long lesson", [createFile()], 90 * 60 + 1, /длиннее 90 минут/],
    ["two files", [createFile("1.mp4"), createFile("2.mp4")], 60, /по одному/],
])("%s is not accepted", async (_case, files, duration, message) => {
    vi.mocked(readDuration).mockResolvedValue(duration);
    await chooseFiles(...files);
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByLabelText("Выбрать файл")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Убрать файл/ })).not.toBeInTheDocument();

    vi.mocked(readDuration).mockResolvedValue(90 * 60);
    fireEvent.change(screen.getByLabelText("Выбрать файл"), {
        target: { files: [createFile("good.webm", 2 * GIGABYTE)] },
    });
    expect(await screen.findByText("good.webm")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
});

test("a teacher without students sees who adds them", async () => {
    server.use(http.get(`${API_URL}/students`, () => HttpResponse.json([])));
    await login("teacher@test.kz", "12345678");
    renderAt("/teacher/upload");
    expect(await screen.findByText("Пока нет учеников")).toBeInTheDocument();
    expect(screen.queryByLabelText("Дата урока")).not.toBeInTheDocument();
});

test("a failed request can be repeated", async () => {
    server.use(
        http.get(`${API_URL}/students`, () => new HttpResponse(null, { status: 503 }), {
            once: true,
        })
    );
    await login("teacher@test.kz", "12345678");
    renderAt("/teacher/upload");
    fireEvent.click(await screen.findByRole("button", { name: "Повторить" }));
    expect(await screen.findByRole("combobox", { name: "Ученик" })).toBeInTheDocument();
});
