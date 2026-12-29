import { useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslation } from "react-i18next";
import { Check, Upload } from "lucide-react";
import { cn } from "cn";
import { ApiError } from "@/api/client";
import type { Student } from "@/api/students";
import Field from "@/components/Field";
import FileDrop from "@/components/FileDrop";
import FormError from "@/components/FormError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { today } from "@/lib/dates";
import LanguageCards from "./LanguageCards";
import readDuration from "./readDuration";
import Recording from "./Recording";
import RecordingProgress from "./RecordingProgress";
import { newLessonSchema } from "./schemas";
import type { NewLesson } from "./schemas";
import StudentSelect from "./StudentSelect";
import type useUploadLesson from "./useUploadLesson";

const reasons: Record<number, string> = { 403: "upload.noConsent", 404: "upload.noEnrollment" };

function errorText(error: Error) {
    return error instanceof ApiError ? (reasons[error.status] ?? "errors.server") : "upload.failed";
}

function onlyEnrollment(student?: Student) {
    return student?.subjects.length === 1 ? student.subjects[0].enrollment_id : "";
}

type Props = {
    students: Student[];
    requested?: Student;
    upload: ReturnType<typeof useUploadLesson>;
};

function UploadForm({ students, requested, upload }: Props) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { mutate, isPending, error, progress, cancel, reset } = upload;
    const recording = useRef<HTMLDivElement>(null);
    const {
        register,
        control,
        setValue,
        setError,
        trigger,
        unregister,
        handleSubmit,
        formState: { errors, isSubmitted },
    } = useForm<NewLesson>({
        resolver: zodResolver(newLessonSchema),
        defaultValues: {
            student_id: requested?.id ?? "",
            enrollment_id: onlyEnrollment(requested),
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
    const isAllowed = student?.consent_status.processing === "given";
    const hasBlocked = students.some((s) => s.consent_status.processing !== "given");
    const fileError = errors.file?.message ?? errors.duration?.message ?? "";

    function fillSubject(id: string) {
        const enrollment = onlyEnrollment(students.find((s) => s.id === id));
        setValue("enrollment_id", enrollment, { shouldValidate: isSubmitted });
        reset();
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

    function send(lesson: NewLesson) {
        focusRecording();
        mutate(lesson, {
            onSuccess: () => navigate("/teacher/lessons"),
            onError: focusRecording,
        });
    }

    return (
        <form
            onSubmit={(event) => handleSubmit(send)(event)}
            className="@container rounded-xl border bg-card p-4 md:p-8"
        >
            {/* The values stay readable during the upload, only changing them is not possible. */}
            <fieldset
                disabled={isPending}
                className={cn(
                    "min-w-0",
                    isPending && "**:disabled:opacity-100 **:has-disabled:opacity-100"
                )}
            >
                <div className="grid gap-x-6 gap-y-5 @lg:grid-cols-2">
                    <Field
                        id="student_id"
                        label="roles.student"
                        hint={hasBlocked && !isAllowed ? "upload.blocked" : undefined}
                        error={errors.student_id?.message}
                    >
                        <Controller
                            control={control}
                            name="student_id"
                            render={({ field, fieldState }) => (
                                <StudentSelect
                                    ref={field.ref}
                                    students={students}
                                    chosen={student}
                                    isInvalid={fieldState.invalid}
                                    // The list opens on a mouse press even in a disabled fieldset.
                                    disabled={isPending}
                                    onChoose={(id) => {
                                        field.onChange(id);
                                        fillSubject(id);
                                    }}
                                />
                            )}
                        />
                        {isAllowed && (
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
                                <NativeSelect
                                    id="enrollment_id"
                                    aria-invalid={!!errors.enrollment_id}
                                    aria-describedby="enrollment_id-note"
                                    {...field}
                                    disabled={!student}
                                >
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
                    <Field
                        id="lesson_date"
                        label="lessons.date"
                        error={errors.lesson_date?.message}
                    >
                        <Input
                            id="lesson_date"
                            type="date"
                            max={today()}
                            aria-invalid={!!errors.lesson_date}
                            aria-describedby="lesson_date-note"
                            className="disabled:bg-transparent"
                            {...register("lesson_date")}
                        />
                    </Field>
                </div>
                <div className="mt-5">
                    <LanguageCards {...register("language")} />
                </div>
                <div
                    ref={recording}
                    tabIndex={-1}
                    className="mt-6 flex flex-col gap-3 outline-none"
                >
                    {isPending && <RecordingProgress file={file} {...progress} />}
                    {!isPending && file && !fileError && (
                        <Recording
                            file={file}
                            duration={duration}
                            onRemove={() => {
                                unregister(["file", "duration"]);
                                focusRecording();
                            }}
                        />
                    )}
                    {file && !fileError ? (
                        <p className="text-xs text-muted-foreground">
                            {t(isPending ? "upload.keepOpen" : "upload.formats")}
                        </p>
                    ) : (
                        <FileDrop
                            title={t("upload.drop")}
                            hint={t("upload.formats")}
                            accept=".mp4,.mov,.mkv,.webm,.mp3,.wav,.m4a,.ogg"
                            onChoose={chooseFile}
                        />
                    )}
                    <FormError error={fileError || (error ? errorText(error) : "")} />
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
            </fieldset>
            <div className="mt-8 flex flex-col-reverse gap-3 @lg:flex-row @lg:justify-end">
                {isPending ? (
                    <Button
                        type="button"
                        variant="outline"
                        disabled={progress.percent === 100}
                        onClick={() => {
                            cancel();
                            focusRecording();
                        }}
                        className="h-11 px-4 text-[15px]"
                    >
                        {t("upload.cancel")}
                    </Button>
                ) : (
                    <>
                        <Button asChild variant="outline" className="h-11 px-4 text-[15px]">
                            <Link to="/teacher/lessons">{t("common.cancel")}</Link>
                        </Button>
                        <Button type="submit" className="h-11 gap-2 px-4 text-[15px]">
                            <Upload />
                            {t("upload.submit")}
                        </Button>
                    </>
                )}
            </div>
        </form>
    );
}

export default UploadForm;
