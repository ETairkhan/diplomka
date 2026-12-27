import type { ComponentProps } from "react";

type Props = Omit<ComponentProps<"input">, "ref"> & {
    label: string;
    partly?: boolean;
};

function TableCheckbox({ label, partly = false, ...props }: Props) {
    return (
        <label className="-m-2.75 flex size-10 cursor-pointer items-center justify-center">
            <input
                type="checkbox"
                aria-label={label}
                className="size-4.5 cursor-pointer accent-primary focus-visible:outline-2 focus-visible:outline-ring"
                ref={(input) => {
                    if (input) {
                        input.indeterminate = partly;
                    }
                }}
                {...props}
            />
        </label>
    );
}

export default TableCheckbox;
