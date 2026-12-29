import { Info } from "lucide-react";

type Props = {
    text: string;
};

function MapLegend({ text }: Props) {
    return (
        <p className="flex gap-2.5 rounded-lg bg-accent px-4 py-3 text-[13px] leading-5 text-blue-800">
            <Info className="mt-0.5 size-4 shrink-0 text-primary" />
            {text}
        </p>
    );
}

export default MapLegend;
