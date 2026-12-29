import { useSearchParams } from "react-router-dom";
import { homeFor } from "@/lib/roles";
import type { Role } from "@/lib/roles";

// The chosen child is a part of the address, so the next page of a parent shows the same child.
function useMenuLink(role: Role) {
    const [params] = useSearchParams();
    const child = params.get("child");

    return (path: string) => ({
        pathname: homeFor(role) + "/" + path,
        search: child ? "?child=" + encodeURIComponent(child) : "",
    });
}

export default useMenuLink;
