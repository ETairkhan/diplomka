import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createInvite } from "@/api/client";
import type { InviteLink } from "@/api/client";

export type CreatedInvite = InviteLink & { email: string };

function useCreateInvite(onCreated: (invite: CreatedInvite) => void) {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: createInvite,
        onSuccess: (link, input) => {
            queryClient.invalidateQueries({ queryKey: ["invites"] });
            onCreated({ ...link, email: input.email });
        },
    });
}

export default useCreateInvite;
