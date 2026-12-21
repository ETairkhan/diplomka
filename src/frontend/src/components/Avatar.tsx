import { initials } from "@/lib/names";

type Props = {
    name: string;
};

function Avatar({ name }: Props) {
    return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-medium text-blue-700">
            {initials(name)}
        </span>
    );
}

export default Avatar;
