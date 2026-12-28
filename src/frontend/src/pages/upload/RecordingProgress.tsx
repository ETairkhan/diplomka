import { useTranslation } from "react-i18next";
import { Upload } from "lucide-react";
import ProgressBar from "@/components/ProgressBar";
import { formatSize } from "@/lib/files";

type Props = {
    file: File;
    percent: number;
    minutesLeft: number;
};

function RecordingProgress({ file, percent, minutesLeft }: Props) {
    const { t } = useTranslation();
    const sent = formatSize((file.size * percent) / 100);
    const details = [t("upload.sent", { sent, total: formatSize(file.size) })];

    if (percent > 0 && percent < 100) {
        details.push(t("upload.minutesLeft", { count: minutesLeft }));
    }

    return (
        <div className="rounded-xl border border-blue-200 bg-card p-4">
            <div className="flex items-start gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                    <Upload className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium wrap-anywhere">{file.name}</p>
                    <p className="text-xs text-muted-foreground">{details.join(" · ")}</p>
                </div>
                <p className="text-sm font-medium whitespace-nowrap text-primary">
                    {t("common.percent", { value: percent })}
                </p>
            </div>
            <ProgressBar value={percent} className="mt-4 h-2" />
        </div>
    );
}

export default RecordingProgress;
