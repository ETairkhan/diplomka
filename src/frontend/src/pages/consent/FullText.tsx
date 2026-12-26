import { useTranslation } from "react-i18next";
import type { ConsentText } from "@/api/consents";
import { useUser } from "@/auth/auth-context";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { fillNames } from "@/lib/names";

type Props = {
    text: ConsentText;
    student: string;
};

function FullText({ text, student }: Props) {
    const user = useUser();
    const { t } = useTranslation();
    const { screen, fullText } = text.content;
    const names = { student, signer: user.full_name };

    return (
        <Dialog>
            <DialogTrigger asChild>
                <Button type="button" variant="link" className="h-10 px-0 text-[13px]">
                    {screen.openFullText}
                </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[680px]">
                <DialogHeader>
                    <DialogTitle>{fullText.title}</DialogTitle>
                    <DialogDescription>
                        {t("consent.version", { version: text.version })}
                    </DialogDescription>
                </DialogHeader>
                {fullText.sections.map((section) => (
                    <section key={section.title}>
                        <h3 className="font-semibold">{section.title}</h3>
                        {section.text.map((paragraph) => (
                            <p key={paragraph} className="mt-2 leading-[1.5]">
                                {fillNames(paragraph, names)}
                            </p>
                        ))}
                    </section>
                ))}
            </DialogContent>
        </Dialog>
    );
}

export default FullText;
