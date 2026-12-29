import type { LessonAnalysis } from "@/api/lessons";

type AssessedTopic = [title: string, index: number, file?: string];

const analyses: Record<string, LessonAnalysis> = {
    "3": createAnalysis([
        ["Квадратные уравнения", 50, "Алгебра, 8 класс.pdf"],
        ["Квадратный корень", 100, "Алгебра, 8 класс.pdf"],
        ["Линейная функция", 100],
        ["Неравенства", 100],
        ["Теорема Виета", 0, "Алгебра, 8 класс.pdf"],
    ]),
    "4": createAnalysis([
        ["Irregular verbs", 50, "Unit 5 — Travel.pdf"],
        ["Present Perfect vs Past Simple", 0, "Grammar — Past tenses.pptx"],
        ["Questions «Have you ever…?»", 100, "Grammar — Past tenses.pptx"],
        ["Vocabulary: Travel", 100],
    ]),
    "5": createAnalysis([
        ["Asking for directions", 50, "Unit 5 — Travel.pdf"],
        ["At the airport", 100],
        ["Booking a hotel", 0, "Unit 5 — Travel.pdf"],
        ["Prepositions of place", 0],
        ["Vocabulary: Travel", 100],
    ]),
    "6": createAnalysis([
        ["Квадратные уравнения", 100, "Алгебра, 8 класс.pdf"],
        ["Линейная функция", 100],
        ["Системы уравнений", 50, "Алгебра, 8 класс.pdf"],
        ["Теорема Виета", 100],
    ]),
    "7": createAnalysis([["Present Perfect", 50, "Grammar — Past tenses.pptx"]]),
    "8": createAnalysis([
        ["Irregular verbs", 0, "Unit 5 — Travel.pdf"],
        ["Past Simple", 0, "Grammar — Past tenses.pptx"],
        ["Used to", 50],
        ["Vocabulary: Travel", 100],
    ]),
    "9": createAnalysis([["Past Simple", 100, "Grammar — Past tenses.pptx"]]),
    "10": createAnalysis([
        ["Irregular verbs", 50],
        ["Past Simple", 100],
        ["Present Perfect", 0, "Grammar — Past tenses.pptx"],
        ["Present Perfect vs Past Simple", 100, "Grammar — Past tenses.pptx"],
        ["Questions «Have you ever…?»", 50],
    ]),
};

function createAnalysis(topics: AssessedTopic[]): LessonAnalysis {
    return {
        topics: topics.map(([title, index, file]) => ({
            topic_id: title,
            title,
            index,
            evidence: [{ material: file ? { file } : null }],
        })),
    };
}

// A lesson that has just been processed has no assessed topics.
export function analysisOf(lessonId: string): LessonAnalysis {
    return analyses[lessonId] ?? { topics: [] };
}
