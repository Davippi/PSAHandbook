// The build prepends the removed paths and the current Quartz 404 template.
export default {
  async fetch(request, env) {
    let path
    try {
      path = decodeURIComponent(new URL(request.url).pathname)
    } catch {
      return new Response("Invalid URL", {status: 400, headers: {"Cache-Control":"no-store"}})
    }
    const target = media.get(path)
    if (target) {
      return new Response(null, {
        status: 302,
        headers: { "Location": target, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
      })
    }
    const clean = path.replace(/\/+$/, "")
    if (paths.has(clean) || (clean.endsWith(".html") && paths.has(clean.slice(0,-5)))) {
      return new Response(request.method === "HEAD" ? null : page, {
        status: 404,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex, nofollow",
          "X-PSA-Status": "unpublished",
        },
      })
    }
    return env.ASSETS.fetch(request)
  },
}
