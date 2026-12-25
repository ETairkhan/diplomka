import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { getInvites } from "@/api/team";
import type { SentInvite } from "@/api/team";
import Badge from "@/components/Badge";
import FormError from "@/components/FormError";
import LoadState from "@/components/LoadState";
import Person from "@/components/Person";
import { Button } from "@/components/ui/button";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { formatDay } from "@/lib/dates";
import useCreateInvite from "./useCreateInvite";
import type { CreatedInvite } from "./useCreateInvite";

const colors = { pending: "gray", accepted: "green", expired: "yellow" } as const;

type Props = {
    onCreated: (invite: CreatedInvite) => void;
};

function InviteList({ onCreated }: Props) {
    const { t } = useTranslation();
    const invites = useQuery({ queryKey: ["invites"], queryFn: getInvites });
    const renewal = useCreateInvite(onCreated);

    if (!invites.data) {
        return <LoadState failed={invites.isError} onRetry={() => invites.refetch()} />;
    }

    if (invites.data.length === 0) {
        return <p className="p-6 text-sm text-muted-foreground">{t("team.noInvites")}</p>;
    }

    function renew(invite: SentInvite) {
        renewal.mutate({
            role: invite.role,
            email: invite.email,
            full_name: invite.full_name,
            student_id: invite.student_id ?? undefined,
        });
    }

    return (
        <>
            {renewal.isError && (
                <div className="p-4">
                    <FormError error="errors.server" />
                </div>
            )}
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>{t("team.invited")}</TableHead>
                        <TableHead className="hidden w-[23%] lg:table-cell">
                            {t("team.role")}
                        </TableHead>
                        <TableHead className="hidden w-[13%] lg:table-cell">
                            {t("team.validUntil")}
                        </TableHead>
                        <TableHead className="w-32 lg:w-[34%]">{t("team.status")}</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {invites.data.map((invite) => (
                        <TableRow key={invite.id}>
                            <TableCell>
                                <Person name={invite.full_name} note={invite.email}>
                                    <p className="text-xs lg:hidden">{t("roles." + invite.role)}</p>
                                </Person>
                            </TableCell>
                            <TableCell className="hidden lg:table-cell">
                                {t("roles." + invite.role)}
                            </TableCell>
                            <TableCell className="hidden lg:table-cell">
                                {invite.status === "accepted" ? "—" : formatDay(invite.expires_at)}
                            </TableCell>
                            <TableCell>
                                <div className="flex flex-col items-start lg:flex-row lg:items-center lg:justify-between">
                                    <Badge color={colors[invite.status]}>
                                        {t("team.invite_" + invite.status)}
                                    </Badge>
                                    {invite.status !== "accepted" && (
                                        <Button
                                            variant="link"
                                            className="h-10 px-0"
                                            disabled={renewal.isPending}
                                            onClick={() => renew(invite)}
                                        >
                                            {t("team.newLink")}
                                        </Button>
                                    )}
                                </div>
                            </TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </>
    );
}

export default InviteList;
