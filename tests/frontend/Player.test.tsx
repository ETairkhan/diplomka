import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import WaveSurfer from "wavesurfer.js";
import { API_URL, login } from "@/api/client";
import { renderAt, server, startServer } from "./helpers";
import { analysis, lesson } from "./reportData";

vi.mock("wavesurfer.js", () => ({ default: { create: vi.fn() } }));

startServer();

const destroyWave = vi.fn();
const transcript = {
    duration_ms: 3_734_000,
    speakers: [
        { label: "SPEAKER_00", role: "teacher" },
        { label: "SPEAKER_01", role: "student" },
        { label: "SPEAKER_02", role: "unknown" },
    ],
    segments: [
        say("SPEAKER_00", 600_000, "Откройте учебник"),
        say("SPEAKER_01", 610_000, "Да, открыла"),
        say("SPEAKER_00", 750_000, "Where did you go last summer?"),
        say("SPEAKER_01", 760_000, "I have been to Almaty last summer"),
        say("SPEAKER_00", 770_000, "Last summer, so we need Past Simple"),
        say("SPEAKER_02", 780_000, "Можно войти?"),
        say("SPEAKER_00", 3_150_000, "Now the articles"),
    ],
};

let links: string[];

beforeEach(() => {
    links = ["https://storage.test/first", "https://storage.test/second"];
    destroyWave.mockClear();
    vi.mocked(WaveSurfer.create)
        .mockReset()
        .mockReturnValue({ destroy: destroyWave } as unknown as WaveSurfer);
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async function (
        this: HTMLMediaElement
    ) {
        setPaused(this, false);
        fireEvent.play(this);
    });
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (
        this: HTMLMediaElement
    ) {
        setPaused(this, true);
        fireEvent.pause(this);
    });
    server.use(
        http.get(`${API_URL}/lessons`, () => HttpResponse.json([lesson])),
        http.get(`${API_URL}/lessons/4/analysis`, () => HttpResponse.json(analysis)),
        http.get(`${API_URL}/lessons/4/transcript`, () => HttpResponse.json(transcript)),
        http.get(`${API_URL}/lessons/4/audio`, () => HttpResponse.json({ url: links.shift() }))
    );
});

afterEach(() => {
    vi.restoreAllMocks();
});

function say(speaker: string, start_ms: number, text: string) {
    return { speaker, start_ms, text, words: [{ start_ms, end_ms: start_ms + 3000 }] };
}

function setPaused(media: HTMLMediaElement, value: boolean) {
    Object.defineProperty(media, "paused", { value, configurable: true });
}

function refuse(part: "audio" | "transcript", status: number) {
    server.use(http.get(`${API_URL}/lessons/4/${part}`, () => new HttpResponse(null, { status })));
}

async function openReport() {
    await login("teacher@test.kz", "12345678");
    renderAt("/teacher/lessons/4");
    await screen.findByRole("heading", { name: "Present Perfect" });
}

async function press(name: string) {
    fireEvent.click(await screen.findByRole("button", { name }));
}

function getAudio() {
    return document.querySelector("audio")!;
}

function playTo(seconds: number) {
    getAudio().currentTime = seconds;
    fireEvent.timeUpdate(getAudio());
}

test("a time code plays the recording from that moment", async () => {
    await openReport();
    await press("Слушать с 12:40");
    expect(getAudio()).toHaveAttribute("src", "https://storage.test/first");
    expect(getAudio().currentTime).toBe(760);
    expect(screen.getByRole("button", { name: "Пауза" })).toBeInTheDocument();
    expect(screen.getByText("12:40 · «I have been to Almaty last summer»")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Слушать с 12:40" })).toHaveAttribute(
        "aria-current",
        "true"
    );
});

test("a moment outside the material can be played too", async () => {
    await openReport();
    await press("Слушать с 52:30");
    expect(getAudio().currentTime).toBe(3150);
    expect(screen.getByText("52:30 · Articles a / an / the")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Слушать с 12:40" })).toHaveAttribute(
        "aria-current",
        "false"
    );
});

test("the big button starts and stops the recording", async () => {
    await openReport();
    await press("Слушать запись");
    expect(getAudio().paused).toBe(false);
    await press("Пауза");
    expect(getAudio().paused).toBe(true);
    expect(screen.getByRole("button", { name: "Слушать запись" })).toBeInTheDocument();
});

test("the position follows the recording and can be changed", async () => {
    await openReport();
    await press("Слушать с 12:40");
    playTo(765);
    const position = screen.getByRole("slider", { name: "Место в записи" });
    expect(position).toHaveValue("765000");
    expect(position).toHaveAttribute("aria-valuetext", "12:45 из 1:02:14");

    fireEvent.change(position, { target: { value: "900000" } });
    expect(getAudio().currentTime).toBe(900);
    expect(position).toHaveAttribute("aria-valuetext", "15:00 из 1:02:14");
    expect(screen.queryByText(/^12:40 · /)).not.toBeInTheDocument();
});

test("the speed goes round in a circle and stays for a new link", async () => {
    await openReport();
    await press("Скорость 1×");
    expect(getAudio().playbackRate).toBe(1.25);
    expect(getAudio().defaultPlaybackRate).toBe(1.25);
    await press("Скорость 1,25×");
    await press("Скорость 1,5×");
    await press("Скорость 2×");
    expect(screen.getByRole("button", { name: "Скорость 1×" })).toBeInTheDocument();
    expect(getAudio().playbackRate).toBe(1);
});

test("the wave is drawn from the words and leaves with the page", async () => {
    server.use(
        http.get(`${API_URL}/lessons/4/transcript`, () =>
            HttpResponse.json({
                ...transcript,
                duration_ms: 300_000,
                segments: [
                    { ...transcript.segments[0], words: [{ start_ms: 0, end_ms: 500 }] },
                    { ...transcript.segments[1], words: [{ start_ms: 300_000, end_ms: 300_250 }] },
                ],
            })
        )
    );
    await openReport();
    await waitFor(() => expect(WaveSurfer.create).toHaveBeenCalledOnce());
    const { media, duration, peaks } = vi.mocked(WaveSurfer.create).mock.calls[0][0];
    const bars = Array.from(peaks![0]);
    expect(media).toBe(getAudio());
    expect(duration).toBe(300);
    expect([bars[0], bars[1], bars[299]]).toEqual([0.5, 0, 0.25]);

    fireEvent.click(screen.getAllByRole("link", { name: "Ученики" })[0]);
    await waitFor(() => expect(destroyWave).toHaveBeenCalledOnce());
});

test("an expired link is replaced and the recording goes on", async () => {
    await openReport();
    await press("Слушать с 12:40");
    playTo(800);
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 16 * 60_000);
    fireEvent.error(getAudio());
    await waitFor(() => expect(getAudio()).toHaveAttribute("src", "https://storage.test/second"));
    // The browser starts a new link from the beginning.
    getAudio().currentTime = 0;
    setPaused(getAudio(), true);
    fireEvent.loadedMetadata(getAudio());
    expect(getAudio().currentTime).toBe(800);
    expect(getAudio().paused).toBe(false);
});

test("a paused recording does not start by itself after a new link", async () => {
    await openReport();
    await press("Слушать с 12:40");
    await press("Пауза");
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 16 * 60_000);
    fireEvent.error(getAudio());
    await waitFor(() => expect(getAudio()).toHaveAttribute("src", "https://storage.test/second"));
    fireEvent.loadedMetadata(getAudio());
    expect(getAudio().currentTime).toBe(760);
    expect(getAudio().paused).toBe(true);
});

async function expireLink() {
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 16 * 60_000);
    let answer = () => {};
    const waiting = new Promise<void>((resolve) => (answer = resolve));
    server.use(
        http.get(`${API_URL}/lessons/4/audio`, async () => {
            await waiting;
            return HttpResponse.json({ url: "https://storage.test/second" });
        })
    );
    fireEvent.error(getAudio());
    return async () => {
        answer();
        await waitFor(() =>
            expect(getAudio()).toHaveAttribute("src", "https://storage.test/second")
        );
        getAudio().currentTime = 0;
        setPaused(getAudio(), true);
        fireEvent.emptied(getAudio());
    };
}

test("a moment chosen while the link is being replaced is not lost", async () => {
    await openReport();
    await press("Слушать с 12:40");
    await press("Пауза");
    const finish = await expireLink();
    await press("Слушать с 52:30");
    await finish();
    fireEvent.loadedMetadata(getAudio());
    expect(getAudio().currentTime).toBe(3150);
    expect(getAudio().paused).toBe(false);
});

test("a pause while the link is being replaced is kept", async () => {
    await openReport();
    await press("Слушать с 12:40");
    const finish = await expireLink();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "900000" } });
    await press("Пауза");
    await finish();
    fireEvent.loadedMetadata(getAudio());
    expect(getAudio().currentTime).toBe(900);
    expect(getAudio().paused).toBe(true);
});

test("the button offers to listen when the browser does not go on by itself", async () => {
    await openReport();
    await press("Слушать с 12:40");
    const finish = await expireLink();
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new Error("NotAllowedError"));
    await finish();
    fireEvent.loadedMetadata(getAudio());
    await press("Слушать запись");
    expect(getAudio().currentTime).toBe(760);
    expect(getAudio().paused).toBe(false);
});

test("a recording that the browser cannot play is explained", async () => {
    await openReport();
    await screen.findByRole("button", { name: "Слушать запись" });
    fireEvent.error(getAudio());
    expect(screen.getByRole("alert")).toHaveTextContent("Не удалось включить запись");
    expect(screen.queryByRole("button", { name: "Слушать запись" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Прочитать с 12:40" })).toBeInTheDocument();
    expect(links).toHaveLength(1);

    await press("Повторить");
    expect(await screen.findByRole("button", { name: "Слушать запись" })).toBeInTheDocument();
    await waitFor(() => expect(getAudio()).toHaveAttribute("src", "https://storage.test/second"));
});

test("a deleted recording leaves the text of the moment", async () => {
    refuse("audio", 404);
    await openReport();
    expect(await screen.findByText(/Записи урока больше нет/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Повторить" })).not.toBeInTheDocument();
    await press("Прочитать с 12:40");
    const dialog = within(await screen.findByRole("dialog", { name: "Фрагмент урока" }));
    expect(dialog.getByText("12:40 · «I have been to Almaty last summer»")).toBeInTheDocument();
    expect(dialog.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
        "Ученик 10:10Да, открыла",
        "Преподаватель 12:30Where did you go last summer?",
        "Ученик 12:40I have been to Almaty last summer",
        "Преподаватель 12:50Last summer, so we need Past Simple",
        "Голос не определён 13:00Можно войти?",
    ]);
    expect(dialog.getAllByRole("listitem")[2]).toHaveAttribute("aria-current", "true");
});

test("the text is found for a moment between two phrases", async () => {
    refuse("audio", 404);
    const outside_material = [{ start_ms: 3_160_000, title: "Articles", comment: "" }];
    server.use(
        http.get(`${API_URL}/lessons/4/analysis`, () =>
            HttpResponse.json({ ...analysis, outside_material })
        )
    );
    await openReport();
    await press("Прочитать с 52:40");
    const items = within(await screen.findByRole("dialog")).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[2]).toHaveTextContent("Now the articles");
    expect(items[2]).toHaveAttribute("aria-current", "true");
});

test("without a consent the recording is closed", async () => {
    refuse("audio", 403);
    await openReport();
    expect(await screen.findByText(/нет согласия на обработку/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Прочитать с 12:40" })).toBeInTheDocument();
});

test.each(["audio", "transcript"] as const)(
    "the report stays when the %s does not load, and it can be loaded again",
    async (part) => {
        refuse(part, 503);
        await openReport();
        expect(await screen.findByText(/^Плеер не загрузился/)).toBeInTheDocument();
        expect(screen.getByRole("heading", { name: "Present Perfect" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Слушать с 12:40" })).not.toBeInTheDocument();

        const answer = part === "audio" ? { url: links[0] } : transcript;
        server.use(http.get(`${API_URL}/lessons/4/${part}`, () => HttpResponse.json(answer)));
        await press("Повторить");
        expect(await screen.findByRole("button", { name: "Слушать запись" })).toBeInTheDocument();
    }
);

test("an answer without a link is not played", async () => {
    links = [];
    await openReport();
    expect(await screen.findByText(/^Плеер не загрузился/)).toBeInTheDocument();
    expect(getAudio()).not.toHaveAttribute("src");
});
