import type { ReactNode } from "react";
import { Link } from "react-router-dom";

type Props = {
    to: string;
    children: ReactNode;
};

function SectionLink({ to, children }: Props) {
    return (
        <Link
            to={to}
            className="-my-2 flex h-10 items-center text-[13px] font-medium text-primary hover:underline"
        >
            {children}
        </Link>
    );
}

export default SectionLink;
