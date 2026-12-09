// Generates the shell cache (out/sw.js) after a static export (NEXT_OUTPUT=export). It precaches the shell of the
// export (HTML, JS, CSS, fonts, and the shell's own pictures: the sign-in screen's photo, public/images/, step 6.2b) so a
// tablet that loses Wi-Fi still opens the app. Served from /app/sw.js, so its scope is /app/. Without out/ (a plain
// `next build` for `next start`) there is nothing to do.
//
// One runtime route (step 6.3a, ADR 0022 decision 8 and the note on ADR 0018): the product photos. Their URLs are public and
// content-addressed (/api/v1/media/items/<sha256>/<rendition>.<ext>, served `immutable`), so a photo never changes under its
// URL and a cached one is always right: CacheFirst, in the cache "product-images", at most 400 files for 30 days, and only a
// 200 is kept (a 404 for a removed photo never is). That is how a pad keeps its photos offline. It matches GET requests on the
// worker's own origin under /api/v1/media/ only: every other /api/ answer (the menu, orders, anything signed in) still goes
// to the network untouched and is never cached.
//
// A second runtime route (ADR 0034): the Help's pictures (public/help/<locale>/<guide>/*.webp, out/help/). They are left out of
// the precache, so an install stays small (about two hundred pictures across both languages); a guide page read once keeps its
// pictures for 30 days, at most 300 files. A picture taken again keeps its URL, so it is StaleWhileRevalidate, not CacheFirst:
// the cached one shows at once and the next visit gets the new one. The guide pages themselves (out/<locale>/help/) are
// precached as usual.
import { existsSync } from "node:fs";
import { generateSW } from "workbox-build";

if (process.env.NEXT_OUTPUT !== "export" || !existsSync("out/index.html")) {
  console.log("build-sw: not a static export build, skipping the shell cache");
  process.exit(0);
}

const { count, size, warnings } = await generateSW({
  globDirectory: "out",
  swDest: "out/sw.js",
  globPatterns: ["**/*.{html,js,css,woff2,woff,svg,ico,png,webp,jpg,webmanifest}"],
  globIgnores: ["sw.js", "workbox-*.js", "push-sw.js", "**/*.map", "help/**"],
  // the push and notification-click handlers of the inbox (public/push-sw.js)
  importScripts: ["push-sw.js"],
  // /app/en/admin/catalog/?kind=product is the same page as /app/en/admin/catalog/
  ignoreURLParametersMatching: [/.*/],
  directoryIndex: "index.html",
  cleanupOutdatedCaches: true,
  clientsClaim: true,
  // a new version's worker waits instead of taking over open tabs (2026-11-20): the old one keeps serving the files the tab started with,
  // so its later parts still load; the tab offers Reload (components/ServiceWorker.tsx), which posts SKIP_WAITING (workbox adds the
  // listener when skipWaiting is off)
  skipWaiting: false,
  // no navigation fallback; two runtime routes, the product photos and the Help's pictures (above): anything else not precached goes to
  // the network untouched
  runtimeCaching: [
    {
      urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/api/v1/media/"),
      handler: "CacheFirst",
      method: "GET",
      options: {
        cacheName: "product-images",
        expiration: { maxEntries: 400, maxAgeSeconds: 30 * 24 * 60 * 60, purgeOnQuotaError: true },
        cacheableResponse: { statuses: [200] },
      },
    },
    {
      urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/app/help/"),
      handler: "StaleWhileRevalidate",
      method: "GET",
      options: {
        cacheName: "help-images",
        expiration: { maxEntries: 300, maxAgeSeconds: 30 * 24 * 60 * 60, purgeOnQuotaError: true },
        cacheableResponse: { statuses: [200] },
      },
    },
  ],
  maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
});
for (const warning of warnings) console.warn(`build-sw: ${warning}`);
console.log(`build-sw: precached ${count} files (${(size / 1024).toFixed(0)} KiB) in out/sw.js`);
