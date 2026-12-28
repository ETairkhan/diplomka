import { useRef } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import type { Student } from "@/api/students";
import Field from "@/components/Field";
import FileDrop from "@/components/FileDrop";
import FormError from "@/components/FormError";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { today } from "@/lib/dates";
import LanguageCards from "./LanguageCards";
import readDuration from "./readDuration";
import Recording from "./Recording";
import { newLessonSchema } from "./schemas";
import type { NewLesson } from "./schemas";
import StudentSelect from "./StudentSelect";

const columns = "grid gap-x-6 gap-y-5 @lg:grid-cols-2";

type Props = {
    students: Student[];
};

function UploadForm({ students }: Props) {
    const { t } = useTranslation();
    const recording = useRef<HTMLDivElement>(null);
    const {
        register,
        control,
        setValue,
        setError,
        trigger,
        unregister,
        formState: { errors },
    } = useForm<NewLesson>({
        resolver: zodResolver(newLessonSchema),
        defaultValues: {
            student_id: "",
            enrollment_id: "",
            lesson_date: today(),
            language: "mixed",
            denoise_enabled: true,
        },
    });
    const [studentId, file, duration] = useWatch({
        control,
        name: ["student_id", "file", "duration"],
    });
    const student = students.find(({ id }) => id === studentId);
    const hasBlocked = students.some((s) => s.consent_status.processing !== "given");
    const fileError = errors.file?.message ?? errors.duration?.message ?? "";

    function chooseStudent(id: string) {
        const subjects = students.find((s) => s.id === id)?.subjects ?? [];
        setValue("student_id", id);
        setValue("enrollment_id", (subjects.length === 1 && subjects[0].enrollment_id) || "");
    }

    async function chooseFile(files: File[]) {
        if (files.length === 0) {
            return;
        }
        if (files.length > 1) {
            setError("file", { message: "subjects.oneFile" });
            return;
        }
        setValue("duration", await readDuration(files[0]));
        setValue("file", files[0]);
        if (await trigger(["file", "duration"])) {
            focusRecording();
        }
    }

    // The pressed button disappears, so the keyboard goes on from the same place.
    function focusRecording() {
        recording.current?.focus({ preventScroll: true });
    }

    return (
        <form
            onSubmit={(event) => event.preventDefault()}
            className="@container rounded-xl border bg-card p-4 md:p-8"
        >
            <div className={columns}>
                <Field
                    id="student_id"
                    label="roles.student"
                    hint={hasBlocked && !student ? "upload.blocked" : undefined}
                    error={errors.student_id?.message}
                >
                    <StudentSelect students={students} chosen={student} onChoose={chooseStudent} />
                    {student && (
                        <p className="flex items-center gap-1.5 text-xs text-status-green-text">
                            <Check className="size-3.5" />
                            {t("upload.consentGiven")}
                        </p>
                    )}
                </Field>
                <Field
                    id="enrollment_id"
                    label="students.subject"
                    error={errors.enrollment_id?.message}
                >
                    <Controller
                        control={control}
                        name="enrollment_id"
                        render={({ field }) => (
                            <NativeSelect id="enrollment_id" {...field} disabled={!student}>
                                <option value="">{t("common.choose")}</option>
                                {student?.subjects.map((subject) => (
                                    <option key={subject.id} value={subject.enrollment_id}>
                                        {subject.name}
                                    </option>
                                ))}
                            </NativeSelect>
                        )}
                    />
                </Field>
                <Field id="lesson_date" label="lessons.date" error={errors.lesson_date?.message}>
                    <Input
                        id="lesson_date"
                        type="date"
                        max={today()}
                        aria-invalid={!!errors.lesson_date}
                        aria-describedby="lesson_date-note"
                        {...register("lesson_date")}
                    />
                </Field>
            </div>
            <div className="mt-5">
                <LanguageCards {...register("language")} />
            </div>
            <div ref={recording} tabIndex={-1} className="mt-6 flex flex-col gap-3 outline-none">
                {file && !fileError ? (
                    <>
                        <Recording
                            file={file}
                            duration={duration}
                            onRemove={() => {
                                unregister(["file", "duration"]);
                                focusRecording();
                            }}
                        />
                        <p className="text-xs text-muted-foreground">{t("upload.formats")}</p>
                    </>
                ) : (
                    <FileDrop
                        title={t("upload.drop")}
                        hint={t("upload.formats")}
                        accept=".mp4,.mov,.mkv,.webm,.mp3,.wav,.m4a,.ogg"
                        onChoose={chooseFile}
                    />
                )}
                <FormError error={fileError} />
            </div>
            <div className="mt-6 flex items-center gap-3 border-t border-muted pt-6">
                <Controller
                    control={control}
                    name="denoise_enabled"
                    render={({ field: { value, onChange } }) => (
                        <Switch
                            id="denoise_enabled"
                            aria-describedby="denoise_enabled-note"
                            checked={value}
                            onCheckedChange={onChange}
                        />
                    )}
                />
                <div>
                    <label htmlFor="denoise_enabled" className="text-sm font-medium">
                        {t("upload.denoise")}
                    </label>
                    <p id="denoise_enabled-note" className="text-xs text-muted-foreground">
                        {t("upload.denoiseText")}
                    </p>
                </div>
            </div>
        </form>
    );
}

export default UploadForm;
