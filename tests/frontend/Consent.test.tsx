import { focusManager } from "@tanstack/react-query";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { expect, test } from "vitest";
import { API_URL, login } from "@/api/client";
import { getConsentText, withdrawConsent } from "@/api/consents";
import { renderAt, server, startServer } from "./helpers";

startServer();

const title = "Согласие на обработку записей уроков";
const processing = /Даю согласие на обработку/;
const training = /Разрешаю использовать текст уроков/;

const samal = {
    id: "6",
    full_name: "Самал Тулегенова",
    birth_date: "2013-09-12",
    subjects: [],
    consent_status: { processing: "missing", training: "missing" },
};

async function openAsParent() {
    server.use(http.get(`${API_URL}/students`, () => HttpResponse.json([samal])));
    await login("parent@test.kz", "12345678");
    renderAt("/consent");
    await screen.findByRole("heading", { name: title });
}

test("the consent page names the student and explains who signs", async () => {
    await openAsParent();
    expect(screen.getByText(/Ученик: Самал Тулегенова\. Возраст до 18 лет/)).toBeInTheDocument();
    expect(screen.getByText(/Аудио удаляется через 30 дней/)).toBeInTheDocument();
    expect(screen.getByText("Версия web-1.0")).toBeInTheDocument();
    expect(screen.getByLabelText(processing)).not.toBeChecked();
    expect(screen.getByLabelText(training)).not.toBeChecked();
});

test("the required consent has to be ticked", async () => {
    await openAsParent();
    fireEvent.click(screen.getByLabelText(training));
    fireEvent.click(screen.getByRole("button", { name: "Дать согласие" }));
    expect(await screen.findByText("Отметьте это согласие, чтобы продолжить")).toBeInTheDocument();
    expect(screen.getByLabelText(processing)).toHaveAttribute("aria-invalid", "true");
});

test("the full text has the names of the signer and the student", async () => {
    await openAsParent();
    fireEvent.click(screen.getByRole("button", { name: "Полный текст согласия" }));
    const text = await screen.findByRole("dialog");
    expect(text).toHaveTextContent("Я, Гульнара Садыкова, родитель");
    expect(text).toHaveTextContent("ученика Самал Тулегенова");
    expect(text).not.toHaveTextContent("{{");
});

test("a parent can decide later", async () => {
    await openAsParent();
    fireEvent.click(screen.getByRole("link", { name: "Позже" }));
    expect(await screen.findByText("Кабинет родителя")).toBeInTheDocument();
});

test("the required consent is saved last, so an error means it is not given", async () => {
    const saved: unknown[] = [];
    server.use(
        http.post(`${API_URL}/students/:id/consents`, async ({ request }) => {
            const { type } = (await request.json()) as { type: string };
            if (type === "training") {
                return new HttpResponse(null, { status: 503 });
            }
            saved.push(type);
            return new HttpResponse(null, { status: 201 });
        })
    );
    await openAsParent();
    fireEvent.click(screen.getByLabelText(processing));
    fireEvent.click(screen.getByLabelText(training));
    fireEvent.click(screen.getByRole("button", { name: "Дать согласие" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    expect(saved).toEqual([]);
});

test("the text stays the same while the parent reads it", async () => {
    await openAsParent();
    const text = await getConsentText("parent");
    let studentsLoaded = 0;
    server.use(
        http.get(`${API_URL}/consents/text`, () =>
            HttpResponse.json({ ...text, version: "web-1.1" })
        ),
        http.get(`${API_URL}/students`, () => {
            studentsLoaded += 1;
            return HttpResponse.json([samal]);
        })
    );
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await waitFor(() => expect(studentsLoaded).toBe(1));
    await delay(50);
    focusManager.setFocused(undefined);
    expect(screen.getByText("Версия web-1.0")).toBeInTheDocument();
});

test("if the text was changed the parent is asked to read it again", async () => {
    server.use(
        http.post(`${API_URL}/students/:id/consents`, () => new HttpResponse(null, { status: 400 }))
    );
    await openAsParent();
    fireEvent.click(screen.getByLabelText(processing));
    fireEvent.click(screen.getByRole("button", { name: "Дать согласие" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Текст согласия обновился");
    expect(screen.getByLabelText(processing)).not.toBeChecked();
});

test("if the text does not load the parent can still open the cabinet", async () => {
    server.use(
        http.get(`${API_URL}/consents/text`, () => new HttpResponse(null, { status: 503 }), {
            once: true,
        })
    );
    server.use(http.get(`${API_URL}/students`, () => HttpResponse.json([samal])));
    await login("parent@test.kz", "12345678");
    renderAt("/consent");
    expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось загрузить данные");
    expect(screen.getByRole("link", { name: "Открыть кабинет" })).toHaveAttribute(
        "href",
        "/parent"
    );
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
});

test("a student over 18 signs for themselves", async () => {
    const adult = { ...samal, full_name: "Айгерим Садыкова", birth_date: "2005-03-01" };
    server.use(http.get(`${API_URL}/students`, () => HttpResponse.json([adult])));
    await login("student@test.kz", "12345678");
    renderAt("/consent");
    expect(await screen.findByText(/Вам есть 18 лет/)).toBeInTheDocument();
    expect(screen.getByLabelText(/обработку записей моих уроков/)).toBeInTheDocument();
});

test("a student under 18 goes straight to the cabinet", async () => {
    await login("student@test.kz", "12345678");
    renderAt("/consent");
    expect(await screen.findByText("Кабинет ученика")).toBeInTheDocument();
});

test("a parent of two children is asked about each of them", async () => {
    await login("parent@test.kz", "12345678");
    await withdrawConsent("1", "processing");
    await withdrawConsent("3", "processing");
    renderAt("/consent");
    expect(await screen.findByText(/Ученик: Айгерим Садыкова/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(processing));
    fireEvent.click(screen.getByRole("button", { name: "Дать согласие" }));

    expect(await screen.findByText(/Ученик: Тимур Садыков/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: title })).toHaveFocus();
    expect(screen.getByLabelText(processing)).not.toBeChecked();
    fireEvent.click(screen.getByLabelText(processing));
    fireEvent.click(screen.getByRole("button", { name: "Дать согласие" }));
    expect(await screen.findByText("Кабинет родителя")).toBeInTheDocument();
});
