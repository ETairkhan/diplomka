import { useState } from "react";
import { useMe } from "./auth-context";

function useLogout() {
    const { logout } = useMe();
    const [failed, setFailed] = useState(false);

    async function onLogout() {
        setFailed(false);
        try {
            await logout();
        } catch {
            setFailed(true);
        }
    }

    return { failed, onLogout };
}

export default useLogout;
