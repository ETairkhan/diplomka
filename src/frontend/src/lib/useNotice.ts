import { useEffect, useState } from "react";

function useNotice() {
    // An object, so the same message shown again starts a new countdown.
    const [notice, setNotice] = useState<{ text: string }>();

    useEffect(() => {
        const timer = setTimeout(() => setNotice(undefined), 5000);
        return () => clearTimeout(timer);
    }, [notice]);

    return {
        notice: notice?.text,
        showNotice: (text: string) => setNotice({ text }),
        hideNotice: () => setNotice(undefined),
    };
}

export default useNotice;
