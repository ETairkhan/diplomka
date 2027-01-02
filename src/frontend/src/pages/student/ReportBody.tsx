import { useId } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Lesson, LessonReport } from "@/api/lessons";
import { getStatus } from "@/lib/status";
import { buildMap } from "@/pages/student-card/topicMap";
import TopicGroup from "./TopicGroup";
import TopicStatuses from "./TopicStatuses";

type Props = {
    report: Lesson & LessonReport;
    words: "myLessons" | "parent";
    children: ReactNode;
};

function ReportBody({ report, words, children }: Props) {
    const { t } = useTranslation();
    const titleId = useId();
    const topics = buildMap([report]);

    return (
        <div className="grid items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_23rem] @4xl:gap-6">
            <div className="space-y-4">
                <section
                    aria-labelledby={titleId}
                    className="rounded-xl border bg-card p-4 wrap-anywhere md:p-6"
                >
                    <h2 id={titleId} className="font-semibold">
                        {t(words + ".summary")}
                    </h2>
                    <p className="mt-3 text-[15px] font-medium">{report.title}</p>
                    <p className="mt-1.5 text-[15px] leading-6 text-slate-700">{report.summary}</p>
                </section>
                <TopicGroup
                    group="learned"
                    topics={topics.filter(({ index }) => getStatus(index) === "green")}
                />
                <TopicGroup
                    group="toReview"
                    topics={topics.filter(({ index }) => getStatus(index) !== "green")}
                />
            </div>
            <div className="space-y-4">
                {topics.length > 0 && (
                    <div className="hidden @4xl:block">
                        <TopicStatuses topics={[...topics].reverse()} words={words} />
                    </div>
                )}
                {children}
            </div>
        </div>
    );
}

export default ReportBody;
