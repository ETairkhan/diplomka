import type { AssessedTopic as Topic, LessonAnalysis } from "@/api/lessons";

type Evidence = Topic["evidence"][number];
type Assessed = Exclude<Topic["status"], "not_assessed">;
type ShortTopic = [
    title: string,
    status: Assessed,
    time: string,
    quote: string,
    material?: Evidence["material"],
];

const grammar = { file: "Grammar — Past tenses.pptx", place: "slide 3" };
const travel = { file: "Unit 5 — Travel.pdf", place: "page 14" };
const algebra = { file: "Алгебра, 8 класс.pdf", place: "page 42" };

const typical = {
    learned: { index: 100, kind: "correct", comment: "Ответ верный" },
    partly_learned: { index: 50, kind: "mistake", comment: "Верно только после подсказки" },
    not_learned: { index: 0, kind: "mistake", comment: "Правило пока не понятно" },
} as const;

const analyses: Record<string, LessonAnalysis> = {
    "3": createAnalysis([
        ["Квадратные уравнения", "partly_learned", "11:20", "корни два и минус три", algebra],
        ["Квадратный корень", "learned", "08:40", "корень из ста сорока четырёх — двенадцать"],
        ["Линейная функция", "learned", "04:15", "ка больше нуля, значит, график идёт вверх"],
        ["Неравенства", "learned", "42:30", "при делении на минус знак меняется", algebra],
        ["Теорема Виета", "not_learned", "31:50", "сумма корней равна цэ", algebra],
    ]),
    "4": {
        summary:
            "Говорили о путешествиях и сравнивали Present Perfect и Past Simple. Айгерим уверенно использует новые слова, но путает времена, когда в предложении есть точное время.",
        recommendations: [
            "Разобрать 3–4 примера с last summer, yesterday, in 2020 — это Past Simple",
            "Дать короткую устную практику «Have you ever…? — When did you…?»",
            "Повторить 10 неправильных глаголов из Unit 5",
        ],
        outside_material: [
            {
                start_ms: toMs("52:30"),
                title: "Articles a / an / the",
                comment: "Сравнили the Alps и Almaty",
            },
        ],
        topics: [
            createTopic("Irregular verbs", "partly_learned", {
                reason: "Частые глаголы знает, в редких ошибается.",
                repeated_explanations: 1,
                evidence: [
                    say(
                        "31:10",
                        "correct",
                        "we went there and saw the lake",
                        "Обе формы верные",
                        travel
                    ),
                    say(
                        "33:42",
                        "mistake",
                        "I buyed a ticket",
                        "Правильная форма — bought",
                        travel
                    ),
                ],
            }),
            createTopic("Present Perfect vs Past Simple", "not_learned", {
                reason: "Ставит Present Perfect даже там, где названо точное время в прошлом.",
                repeated_explanations: 3,
                evidence: [
                    say(
                        "12:40",
                        "mistake",
                        "I have been to Almaty last summer",
                        "С last summer нужно Past Simple: I was in Almaty last summer",
                        { ...grammar, place: "slide 6" }
                    ),
                    say(
                        "18:05",
                        "repeat_request",
                        "а когда have, а когда did?",
                        "Просит объяснить правило ещё раз",
                        { ...grammar, place: "slide 5" }
                    ),
                    say(
                        "24:30",
                        "no_answer",
                        "не знаю, что выбрать",
                        "Нужно Past Simple: she visited Paris in 2020",
                        { ...grammar, place: "slide 7" }
                    ),
                ],
            }),
            createTopic("Questions «Have you ever…?»", "learned", {
                reason: "Сама задаёт вопросы и коротко отвечает.",
                confirmed_at: "2026-12-14T15:20:00Z",
                evidence: [
                    say(
                        "21:15",
                        "correct",
                        "have you ever flown a plane?",
                        "Вопрос верный",
                        grammar
                    ),
                ],
            }),
            createTopic("Vocabulary: Travel", "learned", {
                reason: "Использует новые слова в рассказе о поездке.",
                evidence: [
                    say("47:10", "correct", "we left our luggage at the hotel", "Слова подходят", {
                        ...travel,
                        place: "page 10",
                    }),
                ],
            }),
            createTopic("Past Continuous", "not_assessed", { discussed: false }),
            createTopic("Used to", "not_assessed", { discussed: false }),
        ],
    },
    "5": createAnalysis([
        ["Asking for directions", "partly_learned", "26:30", "turn on the left", travel],
        ["At the airport", "learned", "09:12", "I need my boarding pass at the gate"],
        ["Booking a hotel", "not_learned", "14:48", "I want book room", travel],
        ["Prepositions of place", "not_learned", "38:05", "the bank is on the corner of the left"],
        ["Vocabulary: Travel", "learned", "19:30", "my flight was delayed"],
    ]),
    "6": createAnalysis([
        ["Квадратные уравнения", "learned", "06:25", "корни два и минус пять", algebra],
        ["Линейная функция", "learned", "12:10", "прямая проходит через начало координат"],
        ["Системы уравнений", "partly_learned", "29:35", "икс равен трём, и всё", algebra],
        ["Теорема Виета", "learned", "41:00", "произведение корней равно цэ"],
    ]),
    "7": createAnalysis([
        ["Present Perfect", "partly_learned", "19:40", "she never seen the sea", grammar],
    ]),
    "8": createAnalysis([
        ["Irregular verbs", "not_learned", "10:15", "I goed to the park", travel],
        ["Past Simple", "not_learned", "15:30", "yesterday I play football", grammar],
        ["Used to", "partly_learned", "27:45", "I use to live in Astana"],
        ["Vocabulary: Travel", "learned", "33:20", "I packed my suitcase"],
    ]),
    "9": createAnalysis([
        ["Past Simple", "learned", "07:50", "we didn't go out because it rained", grammar],
    ]),
    "10": createAnalysis([
        ["Irregular verbs", "partly_learned", "12:00", "he taked my book"],
        ["Past Simple", "learned", "05:35", "I met my friends on Sunday"],
        ["Present Perfect", "not_learned", "25:10", "I have went home", grammar],
        ["Present Perfect vs Past Simple", "learned", "36:20", "I went there in May", grammar],
        ["Questions «Have you ever…?»", "partly_learned", "28:45", "did you ever been there?"],
    ]),
};

function toMs(time: string): number {
    const [minutes, seconds] = time.split(":").map(Number);
    return (minutes * 60 + seconds) * 1000;
}

function say(
    time: string,
    kind: Evidence["kind"],
    quote: string,
    comment: string,
    material: Evidence["material"] = null
): Evidence {
    return { segment: toMs(time), start_ms: toMs(time), kind, quote, comment, material };
}

function indexOf(status: Topic["status"]): number | null {
    return status === "not_assessed" ? null : typical[status].index;
}

function createTopic(title: string, status: Topic["status"], fields: Partial<Topic>): Topic {
    return {
        // The ID becomes a part of the URL, where a question mark has its own meaning.
        topic_id: title.replace("?", ""),
        title,
        status,
        model_status: status,
        confirmed_at: null,
        discussed: true,
        reason: "",
        repeated_explanations: 0,
        evidence: [],
        index: indexOf(status),
        ...fields,
    };
}

function createAnalysis(topics: ShortTopic[]): LessonAnalysis {
    return {
        summary: `Повторили темы: ${topics.map(([title]) => title).join(", ")}.`,
        recommendations: ["Вернуться к примерам, где были ошибки"],
        outside_material: [],
        topics: topics.map(([title, status, time, quote, material]) => {
            const { kind, comment } = typical[status];
            return createTopic(title, status, {
                evidence: [say(time, kind, quote, comment, material)],
            });
        }),
    };
}

// A lesson that has just been processed has no assessed topics.
export function analysisOf(lessonId: string): LessonAnalysis {
    return analyses[lessonId] ?? createAnalysis([]);
}

export function assessTopic(lessonId: string, topicId: string, status: Topic["status"]): boolean {
    const topic = analysisOf(lessonId).topics.find(({ topic_id }) => topic_id === topicId);
    if (!topic) {
        return false;
    }
    Object.assign(topic, {
        status,
        index: indexOf(status),
        confirmed_at: new Date().toISOString(),
    });
    return true;
}
