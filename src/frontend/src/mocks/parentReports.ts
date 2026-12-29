import type { LessonReport } from "@/api/lessons";
import { analysisOf } from "./analyses";
import { transcriptOf } from "./recordings";

const texts: Record<string, Pick<LessonReport, "title" | "summary">> = {
    "3": {
        title: "Уравнения и графики",
        summary:
            "Тимур уверенно решает неравенства и строит графики. Теорема Виета пока даётся с трудом — её стоит разобрать ещё раз.",
    },
    "4": {
        title: "Путешествия и рассказ о прошлом",
        summary:
            "Айгерим много говорила по-английски и выучила новые слова о путешествиях. Пока путает, как рассказать о событии в прошлом, — эту тему стоит повторить.",
    },
    "7": {
        title: "Рассказ о своём опыте",
        summary: "Айгерим рассказывала, что уже пробовала и где бывала. Иногда нужна подсказка.",
    },
    "9": {
        title: "Как прошли выходные",
        summary: "Айгерим уверенно рассказала, как прошли её выходные.",
    },
    "10": {
        title: "Неправильные глаголы",
        summary: "Учили формы глаголов и читали текст о Лондоне. Глаголы стоит повторить.",
    },
};

const topicNames: Record<string, string> = {
    "Irregular verbs": "Формы неправильных глаголов",
    "Past Simple": "Рассказ о прошлом с датой (Past Simple)",
    "Present Perfect": "Рассказ об опыте (Present Perfect)",
    "Present Perfect vs Past Simple": "Рассказ о прошлом (Present Perfect и Past Simple)",
    "Questions «Have you ever…?»": "Вопросы об опыте",
    "Vocabulary: Travel": "Слова о путешествиях",
};

export function parentReportOf(lessonId: string): LessonReport {
    return {
        ...(texts[lessonId] ?? {
            title: "Разбор тем",
            summary: "На уроке повторяли пройденные темы.",
        }),
        duration_ms: transcriptOf(lessonId).duration_ms,
        topics: analysisOf(lessonId).topics.map(({ topic_id, title, index }) => ({
            topic_id,
            title: topicNames[title] ?? title,
            index,
        })),
    };
}
