import { useMutation, useQueryClient } from "@tanstack/react-query";
import { withdrawConsent } from "@/api/consents";
import type { ConsentText } from "@/api/consents";
import type { Student } from "@/api/students";
import FormError from "@/components/FormError";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { fillNames } from "@/lib/names";

type Props = {
    student: Student;
    text: ConsentText;
    training: boolean;
    onClose: () => void;
};

function Withdraw({ student, text, training, onClose }: Props) {
    const queryClient = useQueryClient();
    const { withdraw } = text.content;
    const withdrawal = useMutation({
        mutationFn: async () => {
            // Processing goes last: until it is withdrawn, the button stays and can be pressed again.
            if (training) {
                await withdrawConsent(student.id, "training");
            }
            await withdrawConsent(student.id, "processing");
        },
        onSettled: () => queryClient.invalidateQueries({ queryKey: ["students"] }),
    });

    return (
        <Dialog onOpenChange={() => withdrawal.reset()}>
            <DialogTrigger asChild>
                <Button variant="link" className="h-10 px-0 text-[13px] text-status-red-text">
                    {withdraw.confirm}
                </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[520px]" onCloseAutoFocus={onClose}>
                <DialogHeader>
                    <DialogTitle>{withdraw.title}</DialogTitle>
                    <DialogDescription>
                        {fillNames(withdraw.text, { student: student.full_name })}
                    </DialogDescription>
                </DialogHeader>
                <FormError error={withdrawal.isError ? "errors.server" : ""} />
                <DialogFooter>
                    <DialogClose asChild>
                        <Button variant="outline" className="h-11 px-4 text-[15px]">
                            {withdraw.cancel}
                        </Button>
                    </DialogClose>
                    <Button
                        className="h-11 bg-destructive px-4 text-[15px] hover:bg-destructive/90"
                        disabled={withdrawal.isPending}
                        onClick={() => withdrawal.mutate()}
                    >
                        {withdraw.confirm}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export default Withdraw;
