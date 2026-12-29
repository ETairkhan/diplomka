import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslation } from "react-i18next";
import FileDrop from "@/components/FileDrop";
import FormError from "@/components/FormError";
import RadioTabs from "@/components/RadioTabs";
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

    function send(files: File[]) {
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
            <FileDrop
                title={
                    uploading
                        ? t("subjects.uploadingFile", { name: uploading })
                        : t("subjects.drop")
                }
                hint={t("subjects.formats")}
                accept=".pdf,.docx,.pptx,.txt,.md"
                disabled={!!uploading}
                onChoose={send}
            />
            <FormError error={errors.file?.message ?? error} />
        </form>
    );
}

export default Dropzone;
