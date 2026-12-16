import { Navigate, Outlet } from "react-router-dom";
import { homeFor } from "@/lib/roles";
import type { Role } from "@/lib/roles";
import { useMe } from "./auth-context";

type Props = {
    roles: Role[];
};

function RequireAuth({ roles }: Props) {
    const { user } = useMe();

    if (!user) {
        return <Navigate to="/login" replace />;
    }
    if (!roles.includes(user.role)) {
        return <Navigate to={homeFor(user.role)} replace />;
    }
    return <Outlet />;
}

export default RequireAuth;
