import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { registerOrganization } from "@/api/client";
import { renderAt, startServer } from "./helpers";

startServer();

async function openNewOrganization(email: string) {
    await registerOrganization({
        organization_name: "Bilim",
        full_name: "Марат Ахметов",
        email,
        password: "parol2024",
    });
    renderAt("/org");
}

test("a new organization sees three steps to the first report", async () => {
    await openNewOrganization("marat@bilim.kz");
    expect(
        await screen.findByRole("heading", { name: "Добро пожаловать, Марат!" })
    ).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByRole("link", { name: "Добавить предмет" })).toHaveAttribute(
        "href",
        "/org/subjects"
    );
    expect(screen.getByRole("button", { name: "Доступно после согласия" })).toBeDisabled();
    expect(screen.getByText("Пока нет учеников")).toBeInTheDocument();
});

test("the first student is added from the second step", async () => {
    await openNewOrganization("first@bilim.kz");
    fireEvent.click(await screen.findByRole("button", { name: "Пригласить ученика" }));
    const form = within(await screen.findByRole("dialog"));
    await form.findByRole("option", { name: "Ерлан Касымов" });
    await form.findByRole("option", { name: "Математика" });
    const values = {
        "Имя и фамилия ученика": "Алихан Серик",
        "Дата рождения": "2004-04-10",
        "Электронная почта ученика": "alikhan@test.kz",
        Преподаватель: "7",
        Предмет: "2",
    };
    for (const [label, value] of Object.entries(values)) {
        fireEvent.change(form.getByLabelText(label), { target: { value } });
    }
    fireEvent.click(form.getByRole("button", { name: "Создать приглашения" }));

    expect(await screen.findByLabelText(/Ссылка для ученика/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Закрыть" }));
    expect(await screen.findByRole("row", { name: /Алихан Серик/ })).toBeInTheDocument();
    expect(screen.getByText("1 ученик · Математика")).toBeInTheDocument();
    expect(screen.queryByText(/Добро пожаловать/)).not.toBeInTheDocument();
    await waitFor(() =>
        expect(screen.getByRole("button", { name: "Добавить ученика" })).toHaveFocus()
    );
});
