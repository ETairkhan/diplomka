import { useTranslation } from "react-i18next";
import { FileText, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDuration, formatSize } from "@/lib/files";
import { isVideo } from "./schemas";

type Props = {
    file: File;
    duration?: number;
    onRemove: () => void;
};

function Recording({ file, duration, onRemove }: Props) {
    const { t } = useTranslation();
    const details = [
        t(isVideo(file.name) ? "upload.video" : "upload.audio"),
        formatSize(file.size),
        duration === undefined ? t("upload.unknownDuration") : formatDuration(duration),
    ];

    return (
        <div className="flex items-center gap-4 rounded-xl border border-input bg-background p-4">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                <FileText className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
                <p className="text-sm font-medium wrap-anywhere">{file.name}</p>
                <p className="text-xs text-muted-foreground">{details.join(" · ")}</p>
            </div>
            <Button
                type="button"
                variant="ghost"
                aria-label={t("upload.remove", { name: file.name })}
                className="size-10 text-muted-foreground"
                onClick={onRemove}
            >
                <X />
            </Button>
        </div>
    );
}

export default Recording;
