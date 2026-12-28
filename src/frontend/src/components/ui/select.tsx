import * as React from "react";
import { cn } from "cn";
import { Select as SelectPrimitive } from "radix-ui";
import { CheckIcon, ChevronDownIcon } from "lucide-react";

function Select(props: React.ComponentProps<typeof SelectPrimitive.Root>) {
    return <SelectPrimitive.Root data-slot="select" {...props} />;
}

function SelectValue(props: React.ComponentProps<typeof SelectPrimitive.Value>) {
    return <SelectPrimitive.Value data-slot="select-value" {...props} />;
}

function SelectTrigger({
    className,
    children,
    ...props
}: React.ComponentProps<typeof SelectPrimitive.Trigger>) {
    return (
        <SelectPrimitive.Trigger
            data-slot="select-trigger"
            className={cn(
                "flex h-12 w-full items-center justify-between gap-2 rounded-lg border border-input px-2.5 text-left text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-expanded:border-primary aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 sm:h-11 md:text-sm",
                className
            )}
            {...props}
        >
            {children}
            <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </SelectPrimitive.Trigger>
    );
}

function SelectContent({
    className,
    children,
    ...props
}: React.ComponentProps<typeof SelectPrimitive.Content>) {
    return (
        <SelectPrimitive.Portal>
            <SelectPrimitive.Content
                data-slot="select-content"
                position="popper"
                sideOffset={4}
                className={cn(
                    "z-50 max-h-(--radix-select-content-available-height) w-[456px] max-w-[calc(100vw-2rem)] min-w-(--radix-select-trigger-width) overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg",
                    className
                )}
                {...props}
            >
                <SelectPrimitive.Viewport className="p-2">{children}</SelectPrimitive.Viewport>
            </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
    );
}

function SelectItem({
    className,
    children,
    ...props
}: React.ComponentProps<typeof SelectPrimitive.Item>) {
    return (
        <SelectPrimitive.Item
            data-slot="select-item"
            className={cn(
                "flex min-h-14 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm outline-none select-none data-disabled:cursor-not-allowed data-highlighted:bg-accent",
                className
            )}
            {...props}
        >
            {children}
            <SelectPrimitive.ItemIndicator className="ml-auto">
                <CheckIcon className="size-4 text-primary" />
            </SelectPrimitive.ItemIndicator>
        </SelectPrimitive.Item>
    );
}

function SelectItemText(props: React.ComponentProps<typeof SelectPrimitive.ItemText>) {
    return <SelectPrimitive.ItemText data-slot="select-item-text" {...props} />;
}

export { Select, SelectContent, SelectItem, SelectItemText, SelectTrigger, SelectValue };
