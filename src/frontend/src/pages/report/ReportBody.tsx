import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import type { LessonAnalysis } from "@/api/lessons";
import LessonNotes from "./LessonNotes";
import Player from "./Player";
import TopicList from "./TopicList";

type Props = {
    analysis: LessonAnalysis;
    subjectId: string;
};

function ReportBody({ analysis, subjectId }: Props) {
    const { t } = useTranslation();
    // An object, so the same message shown again starts a new countdown.
    const [notice, setNotice] = useState<{ text: string }>();

    useEffect(() => {
        const timer = setTimeout(() => setNotice(undefined), 5000);
        return () => clearTimeout(timer);
    }, [notice]);

    function showNotice(text: string) {
        setNotice({ text });
    }

    return (
        <Player topics={analysis.topics}>
            <div className="@container [&_:is(a,button)]:scroll-mt-36">
                <div className="grid items-start gap-6 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,360px)] @4xl:gap-8">
                    <TopicList topics={analysis.topics} onSaved={showNotice} />
                    <LessonNotes analysis={analysis} subjectId={subjectId} onSaved={showNotice} />
                </div>
            </div>
            {/* An open window hides the page from screen readers, except for elements with aria-live. */}
            <div
                role="status"
                aria-live="polite"
                className="pointer-events-none fixed inset-x-4 bottom-20 z-40 flex justify-end md:right-6 md:bottom-6"
            >
                {notice && (
                    <p className="flex items-center gap-2.5 rounded-lg bg-slate-900 px-4 py-3 text-sm text-white shadow-lg">
                        <Check className="size-4 shrink-0 text-green-400" />
                        {t(notice.text)}
                    </p>
                )}
            </div>
        </Player>
    );
}

export default ReportBody;
