import { useTranslation } from "react-i18next";
import CopyLink from "@/components/CopyLink";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDay } from "@/lib/dates";
import type { CreatedInvite } from "./useCreateInvite";

type Props = {
    invite: CreatedInvite;
};

function InviteReady({ invite }: Props) {
    const { t } = useTranslation();

    return (
        <>
            <DialogHeader>
                <DialogTitle>{t("team.ready")}</DialogTitle>
                <DialogDescription>
                    {t("team.readyText", {
                        email: invite.email,
                        date: formatDay(invite.expires_at),
                    })}
                </DialogDescription>
            </DialogHeader>
            <CopyLink label={t("team.link")} path={invite.invite_url} />
            <p className="text-xs text-muted-foreground">{t("team.linkNote")}</p>
        </>
    );
}

export default InviteReady;
