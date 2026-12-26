import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Info } from "lucide-react";
import { ApiError } from "@/api/client";
import { getSubjects } from "@/api/subjects";
import { getTeam } from "@/api/team";
import Field from "@/components/Field";
import FormError from "@/components/FormError";
import RadioTabs from "@/components/RadioTabs";
import { Button } from "@/components/ui/button";
import {
    DialogClose,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { needsParent, newStudentSchema } from "./schemas";
import type { NewStudent } from "./schemas";
import useCreateStudent from "./useCreateStudent";
import type { StudentInvite } from "./useCreateStudent";

const languages = { en: "students.english", ru: "students.russian" };
const columns = "grid gap-x-4 gap-y-5 sm:grid-cols-2";

type Props = {
    onCreated: (invites: StudentInvite[]) => void;
};

function StudentForm({ onCreated }: Props) {
    const { t } = useTranslation();
    const { creation, saved, enrolled } = useCreateStudent(onCreated);
    const team = useQuery({ queryKey: ["team"], queryFn: getTeam });
    const subjects = useQuery({ queryKey: ["subjects"], queryFn: getSubjects });
    const {
        register,
        handleSubmit,
        control,
        setError,
        formState: { errors },
    } = useForm<NewStudent>({
        resolver: zodResolver(newStudentSchema),
        defaultValues: {
            full_name: "",
            birth_date: "",
            email: "",
            teacher_id: "",
            subject_id: "",
            teaching_language: "en",
            parent_name: "",
            parent_email: "",
        },
    });
    const withParent = needsParent(useWatch({ control, name: "birth_date" }));
    const teachers = team.data?.filter((m) => m.role === "teacher" && m.status === "active");

    let error = "";
    if (creation.isError) {
        const rejected =
            creation.error instanceof ApiError && [400, 404].includes(creation.error.status);
        error = saved ? "students.unfinished" : "errors.server";
        if (rejected) {
            error = "students.rejected";
        }
    }

    function onSubmit(form: NewStudent) {
        // The server creates such an invitation, but nobody can accept it.
        const hasAccount = (email: string) =>
            team.data?.some((member) => member.email === email.toLowerCase());

        if (hasAccount(form.email)) {
            setError("email", { message: "students.emailTaken" }, { shouldFocus: true });
        } else if (withParent && hasAccount(form.parent_email)) {
            setError("parent_email", { message: "students.emailTaken" }, { shouldFocus: true });
        } else {
            creation.mutate(form);
        }
    }

    return (
        <>
            <DialogHeader>
                <DialogTitle>{t("students.new")}</DialogTitle>
                <DialogDescription>{t("students.newText")}</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
                <fieldset disabled={saved} className={columns}>
                    <Field id="full_name" label="students.name" error={errors.full_name?.message}>
                        <Input
                            id="full_name"
                            autoComplete="off"
                            aria-invalid={!!errors.full_name}
                            aria-describedby="full_name-note"
                            {...register("full_name")}
                        />
                    </Field>
                    <Field
                        id="birth_date"
                        label="students.birthDate"
                        error={errors.birth_date?.message}
                    >
                        <Input
                            id="birth_date"
                            type="date"
                            max={new Date().toISOString().slice(0, 10)}
                            aria-invalid={!!errors.birth_date}
                            aria-describedby="birth_date-note"
                            {...register("birth_date")}
                        />
                    </Field>
                </fieldset>
                <Field id="email" label="students.email" error={errors.email?.message}>
                    <Input
                        id="email"
                        type="email"
                        autoComplete="off"
                        aria-invalid={!!errors.email}
                        aria-describedby="email-note"
                        {...register("email")}
                    />
                </Field>
                <fieldset disabled={enrolled} className={columns}>
                    <div className="sm:col-span-2">
                        <Field
                            id="teacher_id"
                            label="roles.teacher"
                            hint={teachers?.length === 0 ? "students.noTeachers" : undefined}
                            error={team.isError ? "errors.load" : errors.teacher_id?.message}
                        >
                            <NativeSelect
                                id="teacher_id"
                                aria-invalid={!!errors.teacher_id}
                                aria-describedby="teacher_id-note"
                                {...register("teacher_id")}
                            >
                                <option value="">{t("common.choose")}</option>
                                {teachers?.map((teacher) => (
                                    <option key={teacher.id} value={teacher.id}>
                                        {teacher.full_name}
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                    </div>
                    <Field
                        id="subject_id"
                        label="students.subject"
                        hint={subjects.data?.length === 0 ? "students.noSubjects" : undefined}
                        error={subjects.isError ? "errors.load" : errors.subject_id?.message}
                    >
                        <NativeSelect
                            id="subject_id"
                            aria-invalid={!!errors.subject_id}
                            aria-describedby="subject_id-note"
                            {...register("subject_id")}
                        >
                            <option value="">{t("common.choose")}</option>
                            {subjects.data?.map((subject) => (
                                <option key={subject.id} value={subject.id}>
                                    {subject.name}
                                </option>
                            ))}
                        </NativeSelect>
                    </Field>
                    <RadioTabs
                        label="students.language"
                        options={languages}
                        className="h-12 sm:h-11"
                        {...register("teaching_language")}
                    />
                </fieldset>
                {withParent && (
                    <div className={columns}>
                        <Field
                            id="parent_name"
                            label="students.parentName"
                            error={errors.parent_name?.message}
                        >
                            <Input
                                id="parent_name"
                                autoComplete="off"
                                aria-invalid={!!errors.parent_name}
                                aria-describedby="parent_name-note"
                                {...register("parent_name")}
                            />
                        </Field>
                        <Field
                            id="parent_email"
                            label="students.parentEmail"
                            error={errors.parent_email?.message}
                        >
                            <Input
                                id="parent_email"
                                type="email"
                                autoComplete="off"
                                aria-invalid={!!errors.parent_email}
                                aria-describedby="parent_email-note"
                                {...register("parent_email")}
                            />
                        </Field>
                    </div>
                )}
                <p className="flex gap-2.5 rounded-lg bg-background p-4 text-[13px] leading-[1.5] text-slate-600">
                    <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    {t(withParent ? "students.consentByParent" : "students.consentByStudent")}
                </p>
                <FormError error={error} />
                <DialogFooter>
                    <DialogClose asChild>
                        <Button
                            type="button"
                            variant="outline"
                            className="h-11 px-4 text-[15px]"
                            disabled={creation.isPending}
                        >
                            {t("common.cancel")}
                        </Button>
                    </DialogClose>
                    <Button
                        type="submit"
                        className="h-11 px-4 text-[15px]"
                        disabled={creation.isPending}
                    >
                        {t("students.create")}
                    </Button>
                </DialogFooter>
            </form>
        </>
    );
}

export default StudentForm;
