/// <reference types="vitest" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

// Frontend tests live in the repository folder tests/frontend.
// Packages are installed here, in src/frontend/node_modules.
const modules = path.resolve(__dirname, "node_modules");
const testsDir = path.resolve(__dirname, "../../tests/frontend");

// React rarely changes, so its own file stays in the browser cache between releases.
const reactFiles = /[\\/]node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/;

export default defineConfig({
    plugins: [react(), tailwindcss()],
    server: {
        port: 5173,
        fs: { allow: [path.resolve(__dirname, "../..")] },
    },
    build: {
        rollupOptions: {
            output: {
                manualChunks(id) {
                    if (reactFiles.test(id)) {
                        return "react";
                    }
                },
            },
        },
    },
    resolve: {
        alias: {
            "@": path.resolve(__dirname, "src"),
            "@testing-library": path.join(modules, "@testing-library"),
            "@tanstack/react-query": path.join(modules, "@tanstack/react-query"),
            "react-router-dom": path.join(modules, "react-router-dom"),
            "react-dom": path.join(modules, "react-dom"),
            react: path.join(modules, "react"),
            msw: path.join(modules, "msw"),
            "wavesurfer.js": path.join(modules, "wavesurfer.js"),
        },
    },
    test: {
        environment: "jsdom",
        dir: testsDir,
        include: ["**/*.test.{ts,tsx}"],
        setupFiles: [path.join(testsDir, "setup.ts")],
        env: { VITE_API_URL: "http://localhost/api" },
    },
});
