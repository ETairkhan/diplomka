import type { LessonReport } from "@/api/lessons";
import { analysisOf } from "./analyses";
import { transcriptOf } from "./recordings";

const texts: Record<string, Pick<LessonReport, "title" | "summary">> = {
    "1": {
        title: "Планы на каникулы",
        summary: "Рассказывали о планах на зимние каникулы.",
    },
    "4": {
        title: "Путешествия и прошедшее время",
        summary: "Говорили о поездках и сравнивали Present Perfect и Past Simple.",
    },
    "7": {
        title: "Мой опыт",
        summary: "Рассказывали, что уже пробовали и где бывали.",
    },
    "9": {
        title: "Как прошли выходные",
        summary: "Рассказывали о выходных в прошедшем времени.",
    },
    "10": {
        title: "Неправильные глаголы",
        summary: "Учили формы глаголов и читали текст о Лондоне.",
    },
};

const advice: Record<string, string> = {
    "Present Perfect vs Past Simple":
        "Если есть точное время — last summer, yesterday — нужен Past Simple.",
    "Irregular verbs": "Повтори формы: buy — bought — bought, go — went — gone.",
    "Present Perfect": "После have и has нужна третья форма глагола: she has never seen the sea.",
    "Questions «Have you ever…?»": "Задай такие вопросы трём друзьям и запиши ответы.",
    "Vocabulary: Travel": "Опиши новыми словами ещё одну поездку.",
};

export function reportOf(lessonId: string): LessonReport {
    const { summary, topics } = analysisOf(lessonId);
    return {
        ...(texts[lessonId] ?? { title: "Разбор тем", summary }),
        duration_ms: transcriptOf(lessonId).duration_ms,
        topics: topics.map(({ topic_id, title, index }) => ({
            topic_id,
            title,
            index,
            advice: advice[title] ?? "Посмотри примеры из материалов урока.",
        })),
    };
}
