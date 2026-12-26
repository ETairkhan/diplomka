import { useState } from "react";
import type { DragEvent } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslation } from "react-i18next";
import { Upload } from "lucide-react";
import FormError from "@/components/FormError";
import RadioTabs from "@/components/RadioTabs";
import { Button } from "@/components/ui/button";
import { newMaterialSchema } from "./schemas";
import type { NewMaterial } from "./schemas";

const languages = { en: "students.english", ru: "students.russian" };

type Props = {
    uploading?: string;
    error: string;
    onUpload: (material: NewMaterial) => void;
};

function Dropzone({ uploading, error, onUpload }: Props) {
    const { t } = useTranslation();
    const [isOver, setIsOver] = useState(false);
    const {
        register,
        setValue,
        setError,
        handleSubmit,
        formState: { errors },
    } = useForm<NewMaterial>({
        resolver: zodResolver(newMaterialSchema),
        defaultValues: { teaching_language: "en" },
    });

    function send(files: FileList) {
        if (uploading || files.length === 0) {
            return;
        }
        if (files.length > 1) {
            setError("file", { message: "subjects.oneFile" });
            return;
        }
        setValue("file", files[0]);
        handleSubmit(onUpload)();
    }

    function onDrop(event: DragEvent) {
        event.preventDefault();
        setIsOver(false);
        send(event.dataTransfer.files);
    }

    // Without its own form the languages here and in the replacement window are one radio group.
    return (
        <form onSubmit={(event) => event.preventDefault()} className="flex flex-col gap-4">
            <div className="sm:w-64">
                <RadioTabs
                    label="subjects.language"
                    options={languages}
                    className="h-12 sm:h-11"
                    {...register("teaching_language")}
                />
            </div>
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
                    {uploading
                        ? t("subjects.uploadingFile", { name: uploading })
                        : t("subjects.drop")}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{t("subjects.formats")}</p>
                <Button
                    asChild
                    variant="outline"
                    className="relative mt-3 h-10 cursor-pointer px-4 has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-disabled:pointer-events-none has-disabled:opacity-50"
                >
                    <label>
                        {t("subjects.choose")}
                        <input
                            type="file"
                            accept=".pdf,.docx,.pptx,.txt,.md"
                            disabled={!!uploading}
                            className="sr-only"
                            onChange={(event) => {
                                send(event.target.files!);
                                // Without this the same file cannot be chosen twice in a row.
                                event.target.value = "";
                            }}
                        />
                    </label>
                </Button>
            </div>
            <FormError error={errors.file?.message ?? error} />
        </form>
    );
}

export default Dropzone;
