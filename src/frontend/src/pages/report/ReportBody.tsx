import type { LessonAnalysis } from "@/api/lessons";
import Notice from "@/components/Notice";
import useNotice from "@/lib/useNotice";
import LessonNotes from "./LessonNotes";
import Player from "./Player";
import TopicList from "./TopicList";

type Props = {
    analysis: LessonAnalysis;
    subjectId: string;
};

function ReportBody({ analysis, subjectId }: Props) {
    const { notice, showNotice } = useNotice();

    return (
        <Player topics={analysis.topics}>
            <div className="@container [&_:is(a,button)]:scroll-mt-36">
                <div className="grid items-start gap-6 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,360px)] @4xl:gap-8">
                    <TopicList topics={analysis.topics} onSaved={showNotice} />
                    <LessonNotes analysis={analysis} subjectId={subjectId} onSaved={showNotice} />
                </div>
            </div>
            <Notice text={notice} />
        </Player>
    );
}

export default ReportBody;
