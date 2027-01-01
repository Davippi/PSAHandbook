import type { Element, Root } from "hast"
import { toString } from "hast-util-to-string"
import { visit, SKIP } from "unist-util-visit"
import type { ProcessedContent, QuartzPluginData } from "../plugins/vfile"
import { FullSlug } from "../util/path"
import { isOverview } from "../util/sections"
import legacyPages from "../../migration/legacy-urls.json"

type Lesson = QuartzPluginData & { slug: FullSlug }
type Direction = "prev" | "next"
type Destination = Pick<Lesson, "slug" | "frontmatter" | "relativePath">
function destination({ slug, frontmatter, relativePath }: Lesson): Destination {
  return { slug, frontmatter, relativePath }
}
type Step = { label: string; target: Destination; text: string; anchor?: string }
type Steps = Partial<Record<Direction, Step>>
type Reading = { steps: Steps; related: Destination[]; completion?: string }

declare module "vfile" {
  interface DataMap {
    reading?: Reading
    latestLessons?: Destination[]
  }
}

function isLesson(f: QuartzPluginData): f is Lesson {
  return (
    !!f.slug &&
    f.slug !== "index" &&
    !isOverview(f.slug) &&
    !f.slug.endsWith("/index") &&
    !f.slug.startsWith("tags/")
  )
}

const order = new Intl.Collator("en", { numeric: true, sensitivity: "base" })
function compare(a: Lesson, b: Lesson) {
  return order.compare(a.slug, b.slug)
}
const folder = (f: Lesson) => f.slug.slice(0, f.slug.lastIndexOf("/"))
const subject = (f: Lesson) => f.slug.split("/")[0]

// Recognize only the PSA navigation callouts. Other column layouts stay intact.
// Quartz may place the wikilink in the title and the emoji in another paragraph.
// Extract the resolved link regardless of the original Markdown line break.
const labels =
  /^(Previous lesson|Next lesson|Section guide|Series guide|Review the series|Foundation|Background|Related lesson|End of Series)\b/i
function readSteps(root: Root, current: Lesson, bySlug: Map<string, Lesson>) {
  const steps: Steps = {}
  let completion: string | undefined
  const remove = new Set<Root["children"][number]>()
  for (const node of root.children) {
    if (node.type !== "element" || node.tagName !== "blockquote") continue
    const columns = (node.properties["data-callout"] ?? node.properties.dataCallout) === "columns"
    const boxes: Element[] = []
    if (columns) {
      visit(node, "element", (child) => {
        if (child !== node && child.tagName === "blockquote") {
          boxes.push(child)
          return SKIP
        }
      })
    } else boxes.push(node)
    const names = boxes.map((b) => toString(b).trim().match(labels)?.[1])
    if (!names.some((s) => /^(previous|next) lesson$/i.test(s ?? "")) || names.some((s) => !s))
      continue
    if (
      boxes.length > 2 ||
      (!columns && !node.properties["data-callout"] && !node.properties.dataCallout)
    )
      continue
    const found: Steps = {}
    let valid = true
    let end: string | undefined
    boxes.forEach((box, i) => {
      const label = names[i]!
      if (/^end of series$/i.test(label)) {
        end = toString(box)
          .trim()
          .slice(label.length)
          .replace(/^[\s✔️]+/u, "")
        return
      }
      const direction = /^previous lesson$/i.test(label)
        ? "prev"
        : /^next lesson$/i.test(label)
          ? "next"
          : i
            ? "next"
            : "prev"
      const links: Element[] = []
      visit(box, "element", (el) => {
        if (el.tagName === "a") links.push(el)
      })
      const link = links[0]
      // An unlinked span is Quartz's fallback for an unpublished note.
      if (!link) {
        if (!/[⬅➡]/u.test(toString(box))) valid = false
        return
      }
      const target = bySlug.get(String(link.properties["data-slug"] ?? link.properties.dataSlug))
      if (
        links.length !== 1 ||
        !target ||
        target === current ||
        steps[direction] ||
        found[direction]
      ) {
        valid = false
        return
      }
      const anchor = String(link.properties.href).match(/#.+$/)?.[0]
      found[direction] = { label, target, text: toString(link).trim(), anchor }
    })
    if (!valid) continue
    Object.assign(steps, found)
    completion ??= end
    remove.add(node)
  }
  return { steps, completion, remove }
}

// Use the last deployed order for additions, so republishing an edit doesn't
// promote it. The original Obsidian export has an order but no publication dates.
export async function publicationOrder(files: QuartzPluginData[], prior?: string[]) {
  const lessons = files.filter(isLesson)
  const baseline = new Map(Object.values(legacyPages).map((path, i) => [path, i]))
  const migrated = lessons.filter((f) => baseline.has(f.relativePath!))
  const added = lessons.filter((f) => !baseline.has(f.relativePath!))
  if (
    added.length &&
    !prior &&
    process.env.CF_PAGES &&
    process.env.PSA_BUILD_MODE === "production"
  ) {
    for (let attempt = 0; attempt < 3 && !prior; attempt++) {
      try {
        const url =
          "https://docs.primesystemsacademy.com/static/lesson-order.json?build=" + Date.now()
        const response = await fetch(url, { signal: AbortSignal.timeout(6000), redirect: "error" })
        if (!response.ok) throw new Error(String(response.status))
        const saved: unknown = await response.json()
        if (Array.isArray(saved) && saved.every((s) => typeof s === "string")) prior = saved
      } catch (err) {
        console.warn("Could not load previous PSA publication order", err)
      }
    }
  }
  const existing = new Map(added.map((f) => [String(f.slug), f]))
  const retained: Lesson[] = []
  for (const slug of prior ?? []) {
    const f = existing.get(slug)
    if (f) {
      retained.push(f)
      existing.delete(slug)
    }
  }
  // Break ties within a single publish (or a disconnected local build) using
  // explicit published/created metadata. Never rank by modified or build time.
  const time = (f: Lesson) =>
    Date.parse(f.frontmatter?.published || f.frontmatter?.created || "") || 0
  const fresh = [...existing.values()].sort((a, b) => time(b) - time(a) || compare(a, b))
  const history = [...fresh, ...retained]
  migrated.sort((a, b) => baseline.get(b.relativePath!)! - baseline.get(a.relativePath!)!)
  const home = files.find((f) => f.slug === "index")
  if (home) {
    home.latestLessons = [...history, ...migrated].slice(0, 5).map(destination)
    if (
      home.latestLessons.length &&
      home.toc &&
      !home.toc.some((t) => t.slug === "latest-published-articles")
    )
      home.toc.unshift({
        slug: "latest-published-articles",
        text: "Latest published articles",
        depth: 0,
      })
  }
  return history.map((f) => f.slug)
}

export function prepareReading(content: ProcessedContent[]) {
  const files = content.map(([, f]) => f.data)
  const bySlug = new Map<string, Lesson>()
  const incoming = new Map<string, Set<Lesson>>()
  for (const f of files) {
    if (!f.slug) continue
    bySlug.set(f.slug, f as Lesson)
    for (const slug of f.links ?? []) {
      if (!incoming.has(slug)) incoming.set(slug, new Set())
      incoming.get(slug)!.add(f as Lesson)
    }
  }
  const lessons = files.filter(isLesson).sort(compare)
  const position = new Map(lessons.map((lesson, i) => [lesson, i]))
  const cleaned = new Map<Root, Root>()
  for (const [tree, file] of content) {
    const f = file.data
    if (!isLesson(f)) continue
    const { steps, remove, completion } = readSteps(tree, f, bySlug)
    if (remove.size)
      cleaned.set(tree, { ...tree, children: tree.children.filter((n) => !remove.has(n)) })
    const index = position.get(f)!
    for (const dir of ["prev", "next"] as const) {
      if (steps[dir]) continue
      const target = lessons[index + (dir === "prev" ? -1 : 1)]
      if (
        !target ||
        subject(target) !== subject(f) ||
        target === steps[dir === "prev" ? "next" : "prev"]?.target
      )
        continue
      steps[dir] = {
        target,
        label: dir === "prev" ? "Previous lesson" : "Next lesson",
        text: target.frontmatter!.title,
      }
    }
    if (!steps.prev && !steps.next) {
      const guide = files.find(
        (g) =>
          g.slug &&
          isOverview(g.slug) &&
          f.slug.startsWith(g.slug.slice(0, g.slug.lastIndexOf("/") + 1)) &&
          g.slug.split("/").length === f.slug.split("/").length - 1,
      )
      if (guide)
        steps.prev = {
          label: "Section guide",
          target: guide as Lesson,
          text: guide.frontmatter!.title,
        }
    }
    const skip = new Set([f, steps.prev?.target, steps.next?.target])
    const scores = new Map<Lesson, number>()
    function score(other: Lesson | undefined, n: number) {
      if (!other || skip.has(other) || !isLesson(other)) return
      scores.set(other, (scores.get(other) ?? 0) + n)
    }
    for (const slug of f.links ?? []) score(bySlug.get(slug), 100)
    for (const source of incoming.get(f.slug) ?? []) score(source, 80)
    // Prefer direct references. For sparsely linked lessons, use other articles
    // cited by the same guide or pointing to the same lesson.
    if (scores.size < 3) {
      for (const source of incoming.get(f.slug) ?? []) {
        if (source.slug === "index") continue
        for (const slug of source.links ?? []) score(bySlug.get(slug), 2)
      }
      for (const slug of f.links ?? []) {
        if (slug === "index") continue
        for (const source of incoming.get(slug) ?? []) score(source, 3)
      }
    }
    const rank = (g: Lesson) =>
      scores.get(g)! + (folder(g) === folder(f) ? 18 : subject(g) === subject(f) ? 4 : 0)
    const related = [...scores.keys()]
      .sort(
        (a, b) =>
          rank(b) - rank(a) ||
          Math.abs(position.get(a)! - index) - Math.abs(position.get(b)! - index) ||
          compare(a, b),
      )
      .slice(0, 3)
    // Keep the render data serializable even for reciprocal links.
    for (const step of Object.values(steps)) step.target = destination(step.target)
    f.reading = { steps, related: related.map(destination), completion }
  }
  return cleaned
}
