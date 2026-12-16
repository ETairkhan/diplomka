// @vitest-environment node
import { delay, http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { API_URL, getCurrentUser, login } from "@/api/client";

let refreshCalls = 0;

function errorResponse(status: number, code: string) {
    return HttpResponse.json({ error: { code, message: code, request_id: "1" } }, { status });
}

const server = setupServer(
    http.post(`${API_URL}/auth/login`, () => HttpResponse.json({ access_token: "expired" })),
    http.post(`${API_URL}/auth/refresh`, async () => {
        refreshCalls++;
        await delay(50);
        return HttpResponse.json({ access_token: "fresh" });
    }),
    http.get(`${API_URL}/me`, ({ request }) => {
        if (request.headers.get("Authorization") !== "Bearer fresh") {
            return errorResponse(401, "unauthorized");
        }
        return HttpResponse.json({ full_name: "Test" });
    })
);

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(async () => {
    refreshCalls = 0;
    await login("user@test.com", "12345678");
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

test("on 401 it refreshes the token and repeats the request", async () => {
    const user = await getCurrentUser();
    expect(user.full_name).toBe("Test");
    expect(refreshCalls).toBe(1);
});

test("parallel requests share one refresh", async () => {
    await Promise.all([getCurrentUser(), getCurrentUser(), getCurrentUser()]);
    expect(refreshCalls).toBe(1);
});

test("if refresh fails it throws 401", async () => {
    server.use(
        http.post(`${API_URL}/auth/refresh`, () => errorResponse(401, "invalid_refresh_token"))
    );
    await expect(getCurrentUser()).rejects.toMatchObject({
        status: 401,
        code: "invalid_refresh_token",
    });
});

test("wrong password does not trigger refresh", async () => {
    server.use(http.post(`${API_URL}/auth/login`, () => errorResponse(401, "invalid_credentials")));
    await expect(login("user@test.kz", "wrong")).rejects.toMatchObject({
        status: 401,
    });
    expect(refreshCalls).toBe(0);
});

test("an error without JSON keeps its status", async () => {
    server.use(
        http.get(`${API_URL}/me`, () => HttpResponse.html("<h1>Bad Gateway</h1>", { status: 502 }))
    );
    await expect(getCurrentUser()).rejects.toMatchObject({
        status: 502,
        code: "unknown_error",
    });
});
