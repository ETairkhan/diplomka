import * as React from "react";
import { cn } from "cn";
import { ChevronDownIcon } from "lucide-react";

function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
    return (
        <div data-slot="native-select-wrapper" className={cn("relative", className)}>
            <select
                data-slot="native-select"
                className="h-12 w-full appearance-none rounded-lg border border-input bg-transparent pr-8 pl-2.5 text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 sm:h-11 md:text-sm"
                {...props}
            />
            <ChevronDownIcon
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
        </div>
    );
}

export { NativeSelect };
