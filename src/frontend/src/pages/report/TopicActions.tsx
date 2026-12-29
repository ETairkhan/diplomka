import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import type { AssessedTopic } from "@/api/lessons";
import FormError from "@/components/FormError";
import { Button } from "@/components/ui/button";
import ChangeStatus from "./ChangeStatus";
import useAssessment from "./useAssessment";
import Verdict from "./Verdict";

type Props = {
    topic: AssessedTopic;
    focusCard: () => void;
    onSaved: (message: string) => void;
};

function TopicActions({ topic, focusCard, onSaved }: Props) {
    const { t } = useTranslation();
    const { assess, isPending, error } = useAssessment(topic, onSaved);

    return (
        <>
            <div className="flex flex-wrap items-center gap-3">
                <Verdict topic={topic} />
                <ChangeStatus topic={topic} disabled={isPending} onSaved={onSaved} />
                {!topic.confirmed_at && (
                    <Button
                        aria-label={t("topics.confirmNamed", { name: topic.title })}
                        disabled={isPending}
                        onClick={() => {
                            focusCard();
                            assess(topic.status);
                        }}
                        className="h-10 gap-2 px-3 text-[13px]"
                    >
                        <Check />
                        {t("topics.confirm")}
                    </Button>
                )}
            </div>
            {error && (
                <div className="w-full">
                    <FormError error={error} />
                </div>
            )}
        </>
    );
}

export default TopicActions;
