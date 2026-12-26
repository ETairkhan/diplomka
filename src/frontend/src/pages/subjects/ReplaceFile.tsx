import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import Dropzone from "./Dropzone";
import type { NewMaterial } from "./schemas";

type Props = {
    name: string;
    uploading?: string;
    onReplace: (material: NewMaterial) => void;
};

function ReplaceFile({ name, uploading, onReplace }: Props) {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>
                <Button
                    variant="ghost"
                    aria-label={t("subjects.replaceNamed", { name })}
                    className="-mr-3 size-10 text-muted-foreground"
                >
                    <Ellipsis />
                </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[560px]">
                <DialogHeader>
                    <DialogTitle>{t("subjects.replace")}</DialogTitle>
                    <DialogDescription className="wrap-anywhere">
                        {t("subjects.replaceText", { name })}
                    </DialogDescription>
                </DialogHeader>
                <Dropzone
                    uploading={uploading}
                    error=""
                    onUpload={(material) => {
                        setIsOpen(false);
                        onReplace(material);
                    }}
                />
            </DialogContent>
        </Dialog>
    );
}

export default ReplaceFile;
