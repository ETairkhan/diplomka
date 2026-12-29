import { useId } from "react";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "cn";

type Props = ComponentProps<"input"> & {
    label: string;
    hideLabel?: boolean;
    hint?: string;
    options: Record<string, string>;
    selected?: string;
};

function RadioTabs({ label, hideLabel, hint, options, selected, className, ...props }: Props) {
    const { t } = useTranslation();
    const hintId = useId();

    return (
        <fieldset aria-describedby={hint && hintId}>
            <legend className={hideLabel ? "sr-only" : "mb-1.5 text-[13px] leading-4 font-medium"}>
                {t(label)}
            </legend>
            <div
                className={cn("grid h-10 grid-cols-2 gap-1 rounded-lg bg-secondary p-1", className)}
            >
                {Object.entries(options).map(([value, text]) => (
                    <label
                        key={value}
                        className="flex cursor-pointer items-center justify-center rounded-md text-sm text-slate-600 hover:text-foreground has-checked:bg-card has-checked:font-medium has-checked:text-foreground has-checked:shadow-sm has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
                    >
                        <input
                            type="radio"
                            value={value}
                            checked={selected === undefined ? undefined : selected === value}
                            className="sr-only"
                            {...props}
                        />
                        {t(text)}
                    </label>
                ))}
            </div>
            {hint && (
                <p id={hintId} className="mt-2 text-xs text-muted-foreground">
                    {t(hint)}
                </p>
            )}
        </fieldset>
    );
}

export default RadioTabs;
