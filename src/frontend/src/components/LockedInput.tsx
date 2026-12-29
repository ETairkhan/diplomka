import type { ComponentProps } from "react";
import { Lock } from "lucide-react";
import { Input } from "@/components/ui/input";

function LockedInput(props: ComponentProps<"input">) {
    return (
        <div className="relative">
            <Input {...props} readOnly className="bg-background pr-11 text-muted-foreground" />
            <Lock className="absolute inset-y-0 right-3.5 my-auto size-4 text-muted-foreground" />
        </div>
    );
}

export default LockedInput;
