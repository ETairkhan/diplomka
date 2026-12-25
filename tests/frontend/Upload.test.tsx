import { screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { login } from "@/api/client";
import { renderAt, startServer } from "./helpers";

startServer();

test("a lesson cannot be uploaded for a student without consent", async () => {
    await login("teacher@test.kz", "12345678");
    renderAt("/teacher/upload");
    expect(await screen.findByRole("option", { name: "Айгерим Садыкова" })).toBeEnabled();
    expect(screen.getByRole("option", { name: "Самал Тулегенова (нет согласия)" })).toBeDisabled();
    expect(
        screen.getByText(/Без согласия запись загрузить нельзя.*в своём кабинете/)
    ).toBeInTheDocument();
});
