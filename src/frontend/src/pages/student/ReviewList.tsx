import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Section from "@/components/Section";
import { getStatus, statusFills, statusTexts } from "@/lib/status";
import type { MapTopic } from "@/pages/student-card/topicMap";

const MAX_TOPICS = 5;

type Props = {
    topics: MapTopic[];
};

function ReviewList({ topics }: Props) {
    const { t } = useTranslation();
    const toReview = topics.filter(({ index }) => getStatus(index) !== "green");

    return (
        <Section
            title={t("myLessons.review")}
            action={
                <Link
                    to="/student/map"
                    className="-my-2 flex h-10 items-center text-[13px] font-medium text-primary hover:underline"
                >
                    {t("myLessons.fullMap")}
                </Link>
            }
        >
            {toReview.length === 0 ? (
                <p className="p-6 text-sm text-slate-600">{t("myLessons.nothingToReview")}</p>
            ) : (
                <ul className="space-y-6 p-6 text-sm text-slate-600">
                    {toReview.slice(0, MAX_TOPICS).map(({ id, title, index, advice }) => {
                        const status = getStatus(index);
                        return (
                            <li key={id} className="flex gap-4">
                                <span
                                    className={"w-1 shrink-0 rounded-full " + statusFills[status]}
                                />
                                <div className="min-w-0 py-0.5 wrap-anywhere">
                                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                                        <h3 className="text-[15px] font-semibold text-foreground">
                                            {title}
                                        </h3>
                                        <p className={"text-xs font-medium " + statusTexts[status]}>
                                            {t("myLessons.status_" + status)}
                                        </p>
                                    </div>
                                    {advice && <p className="mt-1.5">{advice}</p>}
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
            {toReview.length > MAX_TOPICS && (
                <p className="px-6 pb-6 text-sm text-slate-600">
                    {t("myLessons.more", { count: toReview.length - MAX_TOPICS })}
                </p>
            )}
        </Section>
    );
}

export default ReviewList;
