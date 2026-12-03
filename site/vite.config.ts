import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The website on crestisland.app (Cloudflare Pages). `npm run site:build` builds it into dist-site/ and then the app itself, in
// demo mode, into dist-site/demo/ (see src/dev/demo.ts). One HTML file per page; public/_headers sets the security headers.
const page = (path: string) => resolve(import.meta.dirname, path);
// What public/media holds now, so a page shows a film only once its files are there (src/release.ts).
const media = resolve(import.meta.dirname, "public/media");

export default defineConfig(async () => ({
  plugins: [react()],
  define: {
    __SITE_MEDIA__: JSON.stringify(existsSync(media) ? readdirSync(media) : []),
  },
  root: "site",
  base: "/",
  publicDir: "public",
  build: {
    outDir: "../dist-site",
    emptyOutDir: true,
    // Every image a file of its own: the CSP allows no data: images on these pages.
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        home: page("index.html"),
        whatsNew: page("whats-new/index.html"),
        privacy: page("privacy/index.html"),
        press: page("press/index.html"),
        feedback: page("feedback/index.html"),
        stats: page("stats/index.html"),
        notFound: page("404.html"),
      },
    },
  },
  server: { port: 1431, strictPort: true },
}));
