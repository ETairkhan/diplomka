import { Navigate, Route, Routes } from "react-router-dom";
import AuthProvider from "@/auth/AuthProvider";
import RequireAuth from "@/auth/RequireAuth";
import AppShell from "@/layout/AppShell";
import { menus } from "@/layout/menus";
import { homeFor } from "@/lib/roles";
import type { Role } from "@/lib/roles";
import Invite from "@/pages/auth/Invite";
import Login from "@/pages/auth/Login";
import Register from "@/pages/auth/Register";
import Stub from "@/pages/Stub";

function cabinet(role: Role) {
    return (
        <Route element={<RequireAuth roles={[role]} />}>
            <Route path={homeFor(role)} element={<AppShell role={role} />}>
                <Route index element={<Navigate to={menus[role][0].path} replace />} />
                {menus[role].map((item) => (
                    <Route key={item.path} path={item.path} element={<Stub title={item.label} />} />
                ))}
                {role === "teacher" && (
                    <Route path="upload" element={<Stub title="menu.upload" />} />
                )}
            </Route>
        </Route>
    );
}

function App() {
    return (
        <AuthProvider>
            <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route path="/invite/:token" element={<Invite />} />
                {cabinet("system_admin")}
                {cabinet("org_admin")}
                {cabinet("teacher")}
                {cabinet("student")}
                {cabinet("parent")}
                <Route path="*" element={<Navigate to="/login" replace />} />
            </Routes>
        </AuthProvider>
    );
}

export default App;
