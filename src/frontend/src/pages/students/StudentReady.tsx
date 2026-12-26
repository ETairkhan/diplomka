import { useTranslation } from "react-i18next";
import CopyLink from "@/components/CopyLink";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDay } from "@/lib/dates";
import type { StudentInvite } from "./useCreateStudent";

type Props = {
    invites: StudentInvite[];
};

function StudentReady({ invites }: Props) {
    const { t } = useTranslation();

    return (
        <>
            <DialogHeader>
                <DialogTitle>{t("students.ready")}</DialogTitle>
                <DialogDescription>
                    {t("students.readyText", { date: formatDay(invites[0].expires_at) })}
                </DialogDescription>
            </DialogHeader>
            {invites.map((invite) => {
                const label = t("students.linkFor_" + invite.role, { email: invite.email });
                return (
                    <div key={invite.role} className="flex flex-col gap-1.5">
                        <p className="text-[13px] font-medium wrap-anywhere">{label}</p>
                        <CopyLink label={label} path={invite.invite_url} />
                    </div>
                );
            })}
            <p className="text-xs text-muted-foreground">{t("students.linkNote")}</p>
        </>
    );
}

export default StudentReady;
