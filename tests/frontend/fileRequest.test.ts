import { delay, http, HttpResponse } from "msw";
import { expect, test, vi } from "vitest";
import { API_URL, login, request } from "@/api/client";
import upload from "@/api/upload";
import { server, startServer } from "./helpers";

startServer();

const path = "/subjects/1/materials";

function createForm() {
    const body = new FormData();
    body.append("file", new File(["hello"], "notes.txt"));
    return body;
}

test("a file is sent with the token and reports its progress", async () => {
    let headers = new Headers();
    server.use(
        http.post(API_URL + path, ({ request: sent }) => {
            headers = sent.headers;
            return HttpResponse.json({ id: "9" }, { status: 201 });
        })
    );
    await login("teacher@test.kz", "12345678");
    const onProgress = vi.fn();
    const answer = await request(path, { method: "POST", body: createForm() }, onProgress);
    expect(answer).toEqual({ id: "9" });
    expect(headers.get("Authorization")).toMatch(/^Bearer .+/);
    expect(headers.get("Content-Type")).not.toContain("json");
    expect(onProgress).toHaveBeenLastCalledWith(100);
});

test("an expired token is renewed and the file is sent again", async () => {
    let attempts = 0;
    server.use(
        http.post(API_URL + path, () => {
            attempts += 1;
            return attempts === 1
                ? new HttpResponse(null, { status: 401 })
                : HttpResponse.json({ id: "9" }, { status: 201 });
        })
    );
    await login("teacher@test.kz", "12345678");
    const onProgress = vi.fn();
    await request(path, { method: "POST", body: createForm() }, onProgress);
    expect(attempts).toBe(2);
    expect(onProgress).toHaveBeenCalledTimes(2);
});

test("an answer with an error keeps its status and code", async () => {
    const error = { code: "unsupported_file", message: "", request_id: "1" };
    server.use(http.post(API_URL + path, () => HttpResponse.json({ error }, { status: 415 })));
    await expect(
        request(path, { method: "POST", body: createForm() }, vi.fn())
    ).rejects.toMatchObject({ status: 415, code: "unsupported_file" });
});

test("a lost connection is an error", async () => {
    server.use(http.post(API_URL + path, () => HttpResponse.error()));
    await expect(request(path, { method: "POST", body: createForm() }, vi.fn())).rejects.toThrow();
});

test("a cancelled upload is stopped", async () => {
    server.use(http.put("http://storage.test/lesson", () => delay("infinite")));
    const controller = new AbortController();
    const { signal } = controller;
    const sending = upload("http://storage.test/lesson", { method: "PUT", signal }, vi.fn());
    controller.abort();
    await expect(sending).rejects.toMatchObject({ name: "AbortError" });
});
