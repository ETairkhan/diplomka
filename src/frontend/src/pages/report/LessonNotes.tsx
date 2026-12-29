import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import type { LessonAnalysis } from "@/api/lessons";
import { createTopic } from "@/api/topics";
import Badge from "@/components/Badge";
import { Button } from "@/components/ui/button";
import TopicDialog from "@/pages/topics/TopicDialog";
import TimeCode from "./TimeCode";

type Props = {
    analysis: LessonAnalysis;
    subjectId: string;
    onSaved: (message: string) => void;
};

function LessonNotes({ analysis, subjectId, onSaved }: Props) {
    const { t } = useTranslation();
    const { summary, outside_material, recommendations } = analysis;

    return (
        <div className="space-y-4 text-sm leading-5 wrap-anywhere text-slate-700 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-foreground">
            <section className="rounded-xl border bg-card p-4">
                <h2>{t("report.summary")}</h2>
                <p className="mt-2">{summary}</p>
            </section>
            {outside_material.length > 0 && (
                <section className="rounded-xl border border-amber-300 bg-card p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2>{t("report.outside")}</h2>
                        <Badge color="yellow">{t("report.notInIndex")}</Badge>
                    </div>
                    <p className="mt-2 text-[13px] text-muted-foreground">
                        {t("report.outsideText")}
                    </p>
                    <ul className="mt-3 space-y-3">
                        {outside_material.map(({ start_ms, title, comment }) => (
                            <li key={start_ms + title}>
                                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-medium text-foreground">
                                    {title}
                                    <TimeCode ms={start_ms} text={title} />
                                </p>
                                <p className="mt-1">{comment}</p>
                                <TopicDialog
                                    defaultName={title}
                                    onSave={async (values) => {
                                        await createTopic(subjectId, values);
                                        onSaved("report.savedTopic");
                                    }}
                                >
                                    <Button
                                        variant="outline"
                                        aria-label={t("report.addNamed", { title })}
                                        className="mt-3 h-10 gap-2 px-3 text-[13px]"
                                    >
                                        <Plus />
                                        {t("topics.add")}
                                    </Button>
                                </TopicDialog>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
            <section className="rounded-xl border bg-card p-4">
                <h2>{t("report.next")}</h2>
                <ul className="mt-2 list-disc space-y-2 pl-4 marker:text-primary">
                    {recommendations.map((text) => (
                        <li key={text}>{text}</li>
                    ))}
                </ul>
            </section>
        </div>
    );
}

export default LessonNotes;
