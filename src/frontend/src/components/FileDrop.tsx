import { useState } from "react";
import type { DragEvent } from "react";
import { useTranslation } from "react-i18next";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = {
    title: string;
    hint: string;
    accept: string;
    disabled?: boolean;
    onChoose: (files: File[]) => void;
};

function FileDrop({ title, hint, accept, disabled, onChoose }: Props) {
    const { t } = useTranslation();
    const [isOver, setIsOver] = useState(false);

    function onDrop(event: DragEvent) {
        event.preventDefault();
        setIsOver(false);
        onChoose([...event.dataTransfer.files]);
    }

    return (
        <div
            onDragOver={(event) => {
                event.preventDefault();
                setIsOver(true);
            }}
            onDragLeave={() => setIsOver(false)}
            onDrop={onDrop}
            className={
                "flex flex-col items-center rounded-xl border-2 border-dashed p-4 text-center " +
                (isOver ? "border-primary bg-accent" : "border-blue-200 bg-background")
            }
        >
            <span className="flex size-9 items-center justify-center rounded-full bg-accent text-primary">
                <Upload className="size-5" />
            </span>
            <p role="status" className="mt-2 text-sm font-medium wrap-anywhere">
                {title}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
            <Button
                asChild
                variant="outline"
                className="relative mt-3 h-10 cursor-pointer px-4 has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-disabled:pointer-events-none has-disabled:opacity-50"
            >
                <label>
                    {t("common.chooseFile")}
                    <input
                        type="file"
                        accept={accept}
                        disabled={disabled}
                        className="sr-only"
                        onChange={(event) => {
                            onChoose([...event.target.files!]);
                            // Without this the same file cannot be chosen twice in a row.
                            event.target.value = "";
                        }}
                    />
                </label>
            </Button>
        </div>
    );
}

export default FileDrop;
