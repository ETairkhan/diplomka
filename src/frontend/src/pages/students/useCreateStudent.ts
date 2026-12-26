import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createInvite } from "@/api/client";
import type { CreateInviteInput, InviteLink } from "@/api/client";
import { createStudent, enrollStudent } from "@/api/students";
import { needsParent } from "./schemas";
import type { NewStudent } from "./schemas";

export type StudentInvite = InviteLink & { email: string; role: string };

function useCreateStudent(onCreated: (invites: StudentInvite[]) => void) {
    const queryClient = useQueryClient();
    // A student cannot be deleted, so a repeated attempt continues from the step that failed.
    const [savedId, setSavedId] = useState("");
    const [enrolled, setEnrolled] = useState(false);

    const creation = useMutation({
        // By default a request made offline waits silently, and the open window waits with it.
        networkMode: "always",
        mutationFn: async (form: NewStudent) => {
            const student_id = savedId || (await createStudent(form.full_name, form.birth_date));
            setSavedId(student_id);

            if (!enrolled) {
                await enrollStudent({
                    student_id,
                    teacher_id: form.teacher_id,
                    subject_id: form.subject_id,
                    teaching_language: form.teaching_language,
                });
                setEnrolled(true);
            }

            const people: CreateInviteInput[] = [
                { role: "student", email: form.email, student_id },
            ];
            if (needsParent(form.birth_date)) {
                people.push({
                    role: "parent",
                    email: form.parent_email,
                    full_name: form.parent_name,
                    student_id,
                });
            }
            return Promise.all(
                people.map(async (person) => ({
                    ...(await createInvite(person)),
                    email: person.email,
                    role: person.role,
                }))
            );
        },
        onSuccess: onCreated,
        onSettled: () => {
            queryClient.invalidateQueries({ queryKey: ["students"] });
            queryClient.invalidateQueries({ queryKey: ["invites"] });
        },
    });

    return { creation, saved: savedId !== "", enrolled };
}

export default useCreateStudent;
