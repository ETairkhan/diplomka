import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, test } from "vitest";
import NavList from "@/layout/NavList";
import type { Role } from "@/lib/roles";

function renderMenu(role: Role, path = "/") {
    render(
        <MemoryRouter initialEntries={[path]}>
            <NavList role={role} />
        </MemoryRouter>
    );
}

test("student sees the student menu only", () => {
    renderMenu("student");
    expect(screen.getByText("Мои уроки")).toBeInTheDocument();
    expect(screen.queryByText("Команда")).not.toBeInTheDocument();
});

test("teacher sees the organization section once", () => {
    renderMenu("teacher");
    expect(screen.getAllByText("Организация")).toHaveLength(1);
    expect(screen.getByText("Команда")).toBeInTheDocument();
});

test("links lead into the parent cabinet", () => {
    renderMenu("parent");
    expect(screen.getByRole("link", { name: "Главная" })).toHaveAttribute("href", "/parent/home");
});

test("the chosen child stays in the links of the menu", () => {
    renderMenu("parent", "/parent/home?child=3");
    expect(screen.getByRole("link", { name: "Карта знаний" })).toHaveAttribute(
        "href",
        "/parent/map?child=3"
    );
});
