import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

type Props = {
    failed: boolean;
    onRetry: () => void;
};

function LoadState({ failed, onRetry }: Props) {
    const { t } = useTranslation();

    if (!failed) {
        return <p className="p-6 text-sm text-muted-foreground">{t("common.loading")}</p>;
    }

    return (
        <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 text-sm"
        >
            <p>{t("errors.load")}</p>
            <Button variant="outline" onClick={onRetry}>
                {t("common.retry")}
            </Button>
        </div>
    );
}

export default LoadState;
