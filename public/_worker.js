/**
 * Cloudflare Pages advanced-mode worker.
 *
 * Pages Direct Upload currently returns 404 for multi-file manifests on this
 * project, so the Pages deployment only contains this file. All requests are
 * proxied to the Workers static-assets deployment, which holds the Next.js
 * export. The public pages.dev hostname is preserved.
 */
const ASSET_ORIGIN = "https://japan-train-reminder-assets.buspulse-hk.workers.dev";

export default {
  async fetch(request) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method Not Allowed", {
        status: 405,
        headers: { allow: "GET, HEAD" },
      });
    }

    const incoming = new URL(request.url);
    const target = new URL(incoming.pathname + incoming.search, ASSET_ORIGIN);

    const upstream = await fetch(target, {
      method: request.method,
      headers: request.headers,
      redirect: "manual",
    });

    const headers = new Headers(upstream.headers);
    const location = headers.get("location");
    if (location) {
      headers.set(
        "location",
        location.split(ASSET_ORIGIN).join(incoming.origin),
      );
    }

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers,
    });
  },
};
