// Cloudflare Pages can serve a cached asset after it disappears from the build.
// Route just recently removed note URLs to a non-cacheable 404. Never serve a
// stale page body, and never suppress a republished file or a live redirect.
import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync, existsSync } from "node:fs"
import { slugifyFilePath } from "../quartz/util/path.ts"

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", timeout: 90000,
    maxBuffer: 16 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } })
}

function deletedNotes() {
  // Pages retains old files for up to seven days. Include a safety margin.
  if (!existsSync(".git") && !process.env.CF_PAGES) return []
  if (git("rev-parse", "--is-shallow-repository").trim() === "true") {
    // A depth-one checkout omits the diff against the previous commit.
    // Fetch tree history only, without changing HEAD or the working tree.
    const head = git("rev-parse", "HEAD").trim()
    const since = Math.floor(Date.now()/1000) - 12 * 86400
    const remote = git("remote").split("\n").includes("origin")
      ? "origin" : "https://github.com/Davippi/PSAHandbook.git"
    try {
      const fetch = (...flags) => git("fetch", "--no-tags", "--filter=blob:none", ...flags, remote, head)
      fetch("--shallow-since=" + since)
      // The first removal after a publishing break needs its parent tree too.
      if (git("rev-parse", "--is-shallow-repository").trim() === "true") {
        fetch("--deepen=1")
      }
    } catch {
      throw new Error("Cannot read recent deletion history from shallow checkout. Check Git read access.")
    }
  }
  return git("log", "--first-parent", "--since=10 days ago", "--format=",
    "--no-renames", "--diff-filter=D", "--name-only", "-z", "--", "content/")
    .split("\0").filter(p => p.startsWith("content/") && p.endsWith(".md"))
    .map(p => p.slice("content/".length))
}

const legacy = Object.values(JSON.parse(readFileSync("migration/legacy-urls.json", "utf8")))
const live = new Set(readFileSync("dist/_redirects", "utf8").trim().split("\n")
  .map(line => decodeURIComponent(line.split(" ")[0])))
const retired = new Set()
for (const name of new Set([...legacy, ...deletedNotes()])) {
  const slug = slugifyFilePath(name === "Welcome.md" ? "index.md" : name)
  if (!slug || slug === "index" || slug.split("/").includes("..")) continue
  const path = "/" + slug.replace(/\/index$/, "")
  if (live.has(path) || [path, path+".html", path+"/index.html"].some(p => existsSync("dist"+p))) continue
  retired.add(path)
}

// Each Pages invocation rule may contain at most 100 characters. Where paths
// are long or contain escaping, narrow the prefix and check exact names inside.
function routes(paths) {
  for (const size of [99, 75, 50, 30, 15, 8, 4, 2, 1]) {
    const prefixes = new Set()
    for (const path of paths) {
      const prefix = path.match(/^[/a-zA-Z0-9_.~-]+/)[0].slice(0, size)
      prefixes.add(prefix + "*")
    }
    if (prefixes.size <= 100) return [...prefixes].sort()
  }
}

// Only the staging site ever served the bootstrap images. Its shared Pages
// hostname may still return a cache hit for a deleted file. Route the old
// names to the corresponding live Syncer assets, leaving reused paths alone.
const movedMedia = new Map()
if (process.env.PSA_BUILD_MODE === "staging") {
  const assets = JSON.parse(readFileSync("migration/bootstrap-assets.json", "utf8"))
  for (const { dest, source } of assets) {
    const old = "/" + slugifyFilePath(dest.slice("content/".length))
    const target = "/" + slugifyFilePath(source)
    if (!old.startsWith("/_media/") || existsSync("dist" + old)) continue
    if (existsSync("dist" + target)) {
      movedMedia.set(old, target.split("/").map(encodeURIComponent).join("/"))
    }
  }
}

if (retired.size || movedMedia.size) {
  const include = routes(new Set([...retired, ...movedMedia.keys()]))
  const template = readFileSync("tools/retired-handler.mjs", "utf8")
  const page = readFileSync("dist/404.html","utf8").replace('src="./static/', 'src="/static/').replace('href="."', 'href="/"')
  const script = "const paths = new Set(" + JSON.stringify([...retired].sort()) +
    ");\nconst media = new Map(" + JSON.stringify([...movedMedia]) +
    ");\nconst page = " + JSON.stringify(page) + ";\n" + template
  writeFileSync("dist/_worker.js", script)
  writeFileSync("dist/_routes.json", JSON.stringify({ version: 1, include, exclude: [] }))
  console.log("Protected", retired.size, "removed notes and", movedMedia.size, "old media URLs using", include.length, "rules.")
} else {
  console.log("No retired note routes needed.")
}
