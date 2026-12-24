import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { copyFileSync, existsSync } from "node:fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// https://vite.dev/config/
// الموقع المنشور بياخد البناء المحفوظ في storefront-live/index.html (تصميم الشماعة
// الجديد اللي اتعمل بره الريبو) بدل بناء src/App.tsx، مع الحفاظ على مسارات api/.
const STOREFRONT_PROJECT_ID = "prj_gWTgvoPAnxtjQxUhCNvPeYK0QBU1";

function storefrontArtifact() {
  return {
    name: "storefront-artifact",
    closeBundle() {
      // المشروع ده بيتبني مرتين: مرة للموقع ومرة للوحة الإدارة. البناء المحفوظ
      // بتاع تصميم الشماعة بيتحط في الموقع بس — اللوحة بتفضل تطبيق الإدارة العادي.
      const project = process.env.VERCEL_PROJECT_ID || "";
      if (project && project !== STOREFRONT_PROJECT_ID) return;
      const from = path.resolve(__dirname, "storefront-live/index.html");
      const to = path.resolve(__dirname, "dist/index.html");
      if (existsSync(from)) copyFileSync(from, to);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile(), storefrontArtifact()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
