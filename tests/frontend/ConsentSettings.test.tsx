import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { expect, test } from "vitest";
import { API_URL, getCurrentUser, login } from "@/api/client";
import { getConsentText, giveConsent, withdrawConsent } from "@/api/consents";
import { getStudents } from "@/api/students";
import { renderAt, server, startServer } from "./helpers";

startServer();

const processing = /Даю согласие на обработку/;
const training = /Разрешаю использовать текст уроков/;

async function openSettings(name: string) {
    await login("parent@test.kz", "12345678");
    renderAt("/parent/settings");
    const child = within(await screen.findByRole("group", { name }));
    await child.findByText("Обработка записей уроков");
    return child;
}

async function savedTraining() {
    const [student] = await getStudents();
    return student.consent_status.training;
}

test("an invited parent gives both consents and sees them in the settings", async () => {
    renderAt("/invite/demo");
    fireEvent.change(await screen.findByLabelText("Придумайте пароль"), {
        target: { value: "novyi2024" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Продолжить" }));
    fireEvent.click(await screen.findByLabelText(processing));
    fireEvent.click(screen.getByLabelText(training));
    fireEvent.click(screen.getByRole("button", { name: "Дать согласие" }));

    expect(
        await screen.findByRole("heading", { name: "Самал · Английский язык" })
    ).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("link", { name: /Настройки/ })[0]);
    const child = await screen.findByRole("group", { name: "Самал Тулегенова" });
    expect(await within(child).findByText("Согласие дано")).toBeInTheDocument();
    expect(within(child).getByRole("switch")).toBeChecked();
});

test("the settings show when and which text was accepted", async () => {
    const child = await openSettings("Айгерим Садыкова");
    expect(child.getByText("Согласие дано")).toBeInTheDocument();
    expect(child.getByText(/Дано 24 декабря 2026.*версия текста web-1\.0/)).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Тимур Садыков" })).toBeInTheDocument();
});

test("a parent can turn the training consent on and off", async () => {
    const child = await openSettings("Айгерим Садыкова");
    const toggle = child.getByRole("switch", { name: training });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).not.toBeChecked());
    await waitFor(async () => expect(await savedTraining()).toBe("revoked"));
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).toBeChecked());
    await waitFor(async () => expect(await savedTraining()).toBe("given"));
});

test("the switch turns at once and is not disabled while the server is busy", async () => {
    server.use(http.delete(`${API_URL}/students/:id/consents/:type`, () => delay("infinite")));
    const child = await openSettings("Айгерим Садыкова");
    const toggle = child.getByRole("switch");
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).not.toBeChecked());
    expect(toggle).toBeEnabled();
});

test("quick clicks on the switch reach the server in the same order", async () => {
    const calls: string[] = [];
    server.use(
        http.delete(`${API_URL}/students/:id/consents/:type`, async () => {
            await delay(50);
            calls.push("withdraw");
        }),
        http.post(`${API_URL}/students/:id/consents`, () => {
            calls.push("give");
        })
    );
    const child = await openSettings("Айгерим Садыкова");
    const toggle = child.getByRole("switch");
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).not.toBeChecked());
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).toBeChecked());
    await waitFor(() => expect(calls).toEqual(["withdraw", "give"]));
});

test("if the switch is not saved it goes back and shows an error", async () => {
    server.use(
        http.delete(
            `${API_URL}/students/:id/consents/:type`,
            () => new HttpResponse(null, { status: 503 })
        )
    );
    const child = await openSettings("Айгерим Садыкова");
    fireEvent.click(child.getByRole("switch"));
    expect(await child.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    expect(child.getByRole("switch")).toBeChecked();
});

test("cancel leaves the consent as it was", async () => {
    const child = await openSettings("Айгерим Садыкова");
    fireEvent.click(child.getByRole("button", { name: "Отозвать согласие" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/удалят в течение 3 рабочих дней/)).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Отмена" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(child.getByText("Согласие дано")).toBeInTheDocument();
});

test("if the withdrawal fails the parent sees an error", async () => {
    server.use(
        http.delete(
            `${API_URL}/students/:id/consents/:type`,
            () => new HttpResponse(null, { status: 503 })
        )
    );
    const child = await openSettings("Айгерим Садыкова");
    fireEvent.click(child.getByRole("button", { name: "Отозвать согласие" }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Отозвать согласие" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    expect(child.getByText("Согласие дано")).toBeInTheDocument();
});

test("a withdrawal that stopped halfway can be repeated", async () => {
    server.use(
        http.delete(
            `${API_URL}/students/:id/consents/processing`,
            () => new HttpResponse(null, { status: 503 }),
            { once: true }
        )
    );
    const child = await openSettings("Тимур Садыков");
    fireEvent.click(child.getByRole("button", { name: "Отозвать согласие" }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Отозвать согласие" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Ошибка сервера");

    const confirm = dialog.getByRole("button", { name: "Отозвать согласие" });
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);
    expect(await child.findByText("Согласие отозвано")).toBeInTheDocument();
});

test("a withdrawn consent turns off training and can be given again", async () => {
    const child = await openSettings("Айгерим Садыкова");
    fireEvent.click(child.getByRole("button", { name: "Отозвать согласие" }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Отозвать согласие" }));

    expect(await child.findByText("Согласие отозвано")).toBeInTheDocument();
    await waitFor(() =>
        expect(child.getByText(/Новые записи загружать будет нельзя/)).toHaveFocus()
    );
    expect(child.getByRole("switch")).not.toBeChecked();
    expect(child.getByRole("switch")).toBeDisabled();

    fireEvent.click(child.getByRole("link", { name: "Дать согласие" }));
    fireEvent.click(await screen.findByLabelText(processing));
    fireEvent.click(screen.getByRole("button", { name: "Дать согласие" }));
    const again = within(await screen.findByRole("group", { name: "Айгерим Садыкова" }));
    expect(again.getByText("Согласие дано")).toBeInTheDocument();
    expect(again.queryByText(/Новые записи загружать будет нельзя/)).not.toBeInTheDocument();
});

test("the training consent can be withdrawn even without the main one", async () => {
    await login("parent@test.kz", "12345678");
    await giveConsent("1", "training", await getConsentText("parent"));
    await withdrawConsent("1", "processing");
    const child = await openSettings("Айгерим Садыкова");
    const toggle = child.getByRole("switch");
    expect(toggle).toBeChecked();
    expect(toggle).toBeEnabled();
    fireEvent.click(toggle);
    await waitFor(async () => expect(await savedTraining()).toBe("revoked"));
    await waitFor(() => expect(toggle).toBeDisabled());
});

test("the switch asks to read the new text and then sends its version", async () => {
    const versions: string[] = [];
    await login("parent@test.kz", "12345678");
    const text = await getConsentText("parent");
    await giveConsent("1", "processing", text);
    const child = await openSettings("Айгерим Садыкова");
    server.use(
        http.get(`${API_URL}/consents/text`, () =>
            HttpResponse.json({ ...text, version: "web-1.1" })
        ),
        http.post(`${API_URL}/students/:id/consents`, async ({ request }) => {
            const { text_version } = (await request.json()) as { text_version: string };
            versions.push(text_version);
            return new HttpResponse(null, { status: text_version === "web-1.1" ? 201 : 400 });
        })
    );
    fireEvent.click(child.getByRole("switch"));
    expect(await child.findByRole("alert")).toHaveTextContent("Текст согласия обновился");
    fireEvent.click(child.getByRole("switch"));
    await waitFor(() => expect(versions).toEqual(["web-1.0", "web-1.1"]));
});

test("a new language of the reports is saved at once", async () => {
    const sent: unknown[] = [];
    server.use(
        http.patch(`${API_URL}/me`, async ({ request }) => {
            sent.push(await request.clone().json());
        })
    );
    await openSettings("Айгерим Садыкова");
    expect(screen.getByRole("group", { name: "Язык отчётов" })).toHaveAccessibleDescription(
        "Отчёты придут на этом языке, на каком бы языке ни шёл урок"
    );
    expect(screen.getByRole("radio", { name: "Русский" })).toBeChecked();

    fireEvent.click(screen.getByRole("radio", { name: "English" }));
    await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent("Изменения сохранены")
    );
    expect(sent).toEqual([{ report_language: "en" }]);
    expect(screen.getByRole("radio", { name: "English" })).toBeChecked();
    expect(await getCurrentUser()).toMatchObject({
        report_language: "en",
        full_name: "Гульнара Садыкова",
    });
});

test("when the language is not saved, the previous one stays selected", async () => {
    server.use(
        http.patch(`${API_URL}/me`, () => new HttpResponse(null, { status: 503 }), { once: true })
    );
    await openSettings("Айгерим Садыкова");
    const russian = screen.getByRole("radio", { name: "Русский" });
    fireEvent.click(russian);
    expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    expect(screen.getByRole("radio", { name: "English" })).toBeChecked();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();

    fireEvent.click(russian);
    await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent("Изменения сохранены")
    );
    expect(russian).toBeChecked();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("the message about saving disappears when the next language is not saved", async () => {
    await openSettings("Айгерим Садыкова");
    fireEvent.click(screen.getByRole("radio", { name: "English" }));
    await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent("Изменения сохранены")
    );
    server.use(http.patch(`${API_URL}/me`, () => new HttpResponse(null, { status: 503 })));
    fireEvent.click(screen.getByRole("radio", { name: "Русский" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.getByRole("radio", { name: "English" })).toBeChecked();
});

test("the language changes at once, and after quick clicks the last one is saved", async () => {
    const saved: string[] = [];
    let answer = () => {};
    const busy = new Promise<void>((resolve) => {
        answer = resolve;
    });
    server.use(
        http.patch<never, { report_language: string }>(`${API_URL}/me`, async ({ request }) => {
            const { report_language } = await request.clone().json();
            if (report_language === "ru") {
                await busy;
            }
            saved.push(report_language);
        })
    );
    await openSettings("Айгерим Садыкова");
    const russian = screen.getByRole("radio", { name: "Русский" });
    const english = screen.getByRole("radio", { name: "English" });
    fireEvent.click(russian);
    await waitFor(() => expect(russian).toBeChecked());
    fireEvent.click(english);
    await waitFor(() => expect(english).toBeChecked());
    expect(saved).toEqual([]);

    answer();
    await waitFor(() => expect(saved).toEqual(["ru", "en"]));
    await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent("Изменения сохранены")
    );
    expect(english).toBeChecked();
    expect(await getCurrentUser()).toMatchObject({ report_language: "en" });
});
