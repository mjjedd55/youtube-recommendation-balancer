import { defineConfig } from "vite";
import { build } from "esbuild";
import fs from "node:fs";
export default defineConfig({
  build: {
    target: "chrome116",
    rollupOptions: {
      input: {
        popup: "popup.html",
        dashboard: "dashboard.html",
        offscreen: "offscreen.html",
        background: "src/background.ts",
      },
      output: { entryFileNames: "[name].js" },
    },
  },
  plugins: [
    {
      name: "nawwe-content",
      async writeBundle() {
        const entry = "src/content.tsx";
        const result = await build({
          entryPoints: [entry],
          loader: { ".css": "text" },
          format: "iife",
          bundle: true,
          minify: true,
          metafile: true,
          target: "chrome116",
          outfile: "dist/content.js",
          define: { "process.env.NODE_ENV": '"production"' },
        });
        Object.keys(result.metafile.inputs).forEach((path) =>
          this.addWatchFile(path),
        );
        fs.writeFileSync(
          "dist/NOTICES.txt",
          ["react", "react-dom", "scheduler"]
            .map(
              (n) =>
                n +
                "\n" +
                fs.readFileSync("node_modules/" + n + "/LICENSE", "utf8"),
            )
            .join("\n"),
        );
        if (fs.existsSync("dist/manifest.firefox.json"))
          fs.rmSync("dist/manifest.firefox.json");
        fs.rmSync("dist-firefox", { recursive: true, force: true });
        fs.cpSync("dist", "dist-firefox", { recursive: true });
        fs.copyFileSync(
          "public/manifest.firefox.json",
          "dist-firefox/manifest.json",
        );
      },
    },
  ],
});
