import { Navigate, Route, Routes } from "react-router-dom";
import AuthProvider from "@/auth/AuthProvider";
import RequireAuth from "@/auth/RequireAuth";
import Home from "@/pages/Home";
import Login from "@/pages/auth/Login";

function App() {
    return (
        <AuthProvider>
            <Routes>
                <Route path="/login" element={<Login />} />
                <Route element={<RequireAuth roles={["system_admin"]} />}>
                    <Route path="/admin" element={<Home title="cabinet.system_admin" />} />
                </Route>
                <Route element={<RequireAuth roles={["org_admin"]} />}>
                    <Route path="/org" element={<Home title="cabinet.org_admin" />} />
                </Route>
                <Route element={<RequireAuth roles={["teacher"]} />}>
                    <Route path="/teacher" element={<Home title="cabinet.teacher" />} />
                </Route>
                <Route element={<RequireAuth roles={["student"]} />}>
                    <Route path="/student" element={<Home title="cabinet.student" />} />
                </Route>
                <Route element={<RequireAuth roles={["parent"]} />}>
                    <Route path="/parent" element={<Home title="cabinet.parent" />} />
                </Route>
                <Route path="*" element={<Navigate to="/login" replace />} />
            </Routes>
        </AuthProvider>
    );
}

export default App;
