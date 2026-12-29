import { initials } from "@/lib/names";

type Props = {
    name: string;
    small?: boolean;
};

function Avatar({ name, small }: Props) {
    return (
        <span
            aria-hidden
            className={
                "flex shrink-0 items-center justify-center rounded-full bg-blue-100 font-medium text-blue-700 " +
                (small ? "size-7 text-[10px]" : "size-8 text-xs")
            }
        >
            {initials(name)}
        </span>
    );
}

export default Avatar;
