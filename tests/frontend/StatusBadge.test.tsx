import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import StatusBadge from "@/components/StatusBadge";

test("each status has its own label", () => {
    render(
        <>
            <StatusBadge status="red" />
            <StatusBadge status="yellow" />
            <StatusBadge status="green" />
        </>
    );
    expect(screen.getByText("Не усвоено")).toBeInTheDocument();
    expect(screen.getByText("Частично")).toBeInTheDocument();
    expect(screen.getByText("Усвоено")).toBeInTheDocument();
});
