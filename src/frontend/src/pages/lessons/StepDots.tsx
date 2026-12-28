import { STEP_COUNT } from "./steps";

type Props = {
    step: number;
    failed: boolean;
};

function StepDots({ step, failed }: Props) {
    const current = failed ? "bg-status-red" : "border-2 border-primary";

    return (
        <div aria-hidden className="flex gap-1.5">
            {Array.from({ length: STEP_COUNT }, (_, index) => index + 1).map((dot) => (
                <span
                    key={dot}
                    className={
                        "size-2.5 rounded-full " +
                        (dot < step
                            ? "bg-primary"
                            : dot === step
                              ? current
                              : "border-2 border-input")
                    }
                />
            ))}
        </div>
    );
}

export default StepDots;
