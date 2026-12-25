import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api/client";
import { getStudents } from "@/api/students";
import Field from "@/components/Field";
import FormError from "@/components/FormError";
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
import { newInviteSchema } from "./schemas";
import type { NewInvite } from "./schemas";
import useCreateInvite from "./useCreateInvite";
import type { CreatedInvite } from "./useCreateInvite";

const roles = ["teacher", "student", "parent"];

type Props = {
    onCreated: (invite: CreatedInvite) => void;
};

function InviteForm({ onCreated }: Props) {
    const { t } = useTranslation();
    const creation = useCreateInvite(onCreated);
    const {
        register,
        handleSubmit,
        control,
        formState: { errors },
    } = useForm<NewInvite>({
        resolver: zodResolver(newInviteSchema),
        defaultValues: { role: "teacher", email: "", full_name: "", student_id: "" },
    });
    const role = useWatch({ control, name: "role" });
    const students = useQuery({
        queryKey: ["students"],
        queryFn: getStudents,
        enabled: role !== "teacher",
    });

    let error = "";
    if (creation.isError) {
        const rejected = creation.error instanceof ApiError && creation.error.status === 400;
        error = rejected ? "team.rejected" : "errors.server";
    }

    function onSubmit(invite: NewInvite) {
        creation.mutate({
            role: invite.role,
            email: invite.email,
            full_name: invite.role === "student" ? undefined : invite.full_name,
            student_id: invite.role === "teacher" ? undefined : invite.student_id,
        });
    }

    return (
        <>
            <DialogHeader>
                <DialogTitle>{t("team.newInvite")}</DialogTitle>
                <DialogDescription>{t("team.newInviteText")}</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
                <Field id="role" label="team.role">
                    <NativeSelect id="role" {...register("role")}>
                        {roles.map((value) => (
                            <option key={value} value={value}>
                                {t("roles." + value)}
                            </option>
                        ))}
                    </NativeSelect>
                </Field>
                {role !== "teacher" && (
                    <Field
                        id="student_id"
                        label="roles.student"
                        hint={students.data?.length === 0 ? "team.noStudents" : undefined}
                        error={students.isError ? "errors.load" : errors.student_id?.message}
                    >
                        <NativeSelect
                            id="student_id"
                            aria-invalid={!!errors.student_id}
                            aria-describedby="student_id-note"
                            {...register("student_id")}
                        >
                            <option value="">{t("team.chooseStudent")}</option>
                            {students.data?.map((student) => (
                                <option key={student.id} value={student.id}>
                                    {student.full_name}
                                </option>
                            ))}
                        </NativeSelect>
                    </Field>
                )}
                <Field id="email" label="login.email" error={errors.email?.message}>
                    <Input
                        id="email"
                        type="email"
                        autoComplete="off"
                        aria-invalid={!!errors.email}
                        aria-describedby="email-note"
                        {...register("email")}
                    />
                </Field>
                {role !== "student" && (
                    <Field id="full_name" label="team.fullName" error={errors.full_name?.message}>
                        <Input
                            id="full_name"
                            autoComplete="off"
                            aria-invalid={!!errors.full_name}
                            aria-describedby="full_name-note"
                            {...register("full_name")}
                        />
                    </Field>
                )}
                <FormError error={error} />
                <DialogFooter>
                    <DialogClose asChild>
                        <Button type="button" variant="outline" className="h-11 px-4 text-[15px]">
                            {t("common.cancel")}
                        </Button>
                    </DialogClose>
                    <Button
                        type="submit"
                        className="h-11 px-4 text-[15px]"
                        disabled={creation.isPending}
                    >
                        {t("team.create")}
                    </Button>
                </DialogFooter>
            </form>
        </>
    );
}

export default InviteForm;
