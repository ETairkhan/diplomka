import { Play } from "lucide-react";
import { formatTime } from "@/lib/files";

type Props = {
    ms: number;
};

function TimeCode({ ms }: Props) {
    return (
        <span className="inline-flex h-6 items-center gap-1.5 rounded-md bg-accent px-2 text-xs font-medium whitespace-nowrap text-primary">
            <Play className="size-3" />
            {formatTime(ms)}
        </span>
    );
}

export default TimeCode;
