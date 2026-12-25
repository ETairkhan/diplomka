import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Shield, UserPlus } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import InviteForm from "./InviteForm";
import InviteList from "./InviteList";
import InviteReady from "./InviteReady";
import TeamList from "./TeamList";
import type { CreatedInvite } from "./useCreateInvite";

function Team() {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const [created, setCreated] = useState<CreatedInvite | null>(null);

    function showLink(invite: CreatedInvite) {
        setCreated(invite);
        setOpen(true);
    }

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <PageHeader title={t("team.title")} subtitle={t("team.subtitle")}>
                <DialogTrigger asChild>
                    <Button className="h-10 gap-2 px-4" onClick={() => setCreated(null)}>
                        <UserPlus />
                        {t("team.invite")}
                    </Button>
                </DialogTrigger>
            </PageHeader>

            <section className="overflow-hidden rounded-xl border bg-card">
                <TeamList />
            </section>

            <h2 className="mt-8 mb-4 font-semibold">{t("team.invites")}</h2>
            <section className="overflow-hidden rounded-xl border bg-card">
                <InviteList onCreated={showLink} />
            </section>

            <p className="mt-6 flex gap-2.5 px-4 text-[13px] text-slate-600">
                <Shield className="size-4 shrink-0 text-muted-foreground" />
                {t("team.note")}
            </p>

            <DialogContent>
                {created ? <InviteReady invite={created} /> : <InviteForm onCreated={showLink} />}
            </DialogContent>
        </Dialog>
    );
}

export default Team;
