import { fireEvent, render, screen } from "@testing-library/react";
import { setupServer } from "msw/node";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll } from "vitest";
import App from "@/App";
import { handlers } from "@/mocks/handlers";

export const server = setupServer(...handlers);

export function startServer() {
    beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
    afterEach(() => {
        server.resetHandlers();
        sessionStorage.clear();
    });
    afterAll(() => server.close());
}

export function renderAt(path: string) {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
    });
    render(
        <QueryClientProvider client={queryClient}>
            <MemoryRouter initialEntries={[path]}>
                <App />
            </MemoryRouter>
        </QueryClientProvider>
    );
}

export async function signIn(email: string, password: string) {
    fireEvent.change(await screen.findByLabelText("Электронная почта"), {
        target: { value: email },
    });
    fireEvent.change(screen.getByLabelText("Пароль"), {
        target: { value: password },
    });
    fireEvent.click(screen.getByRole("button", { name: "Войти" }));
}
