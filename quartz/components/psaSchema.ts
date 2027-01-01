import type { Node, Root } from "hast"
import { visit, EXIT } from "unist-util-visit"
import type { GlobalConfiguration } from "../cfg"
import type { QuartzPluginData } from "../plugins/vfile"
import { FullSlug, simplifySlug } from "../util/path"

// Only use a lesson illustration, never a theme logo or a generic social card.
function illustration(tree: Node, canonical: string) {
  let image: string | undefined
  visit(tree as Root, "element", (node) => {
    const src = node.properties.src
    if (node.tagName !== "img" || typeof src !== "string") return
    const url = URL.parse(src, canonical)
    if (
      url &&
      url.origin === new URL(canonical).origin &&
      /\/Illustrations\/.+\.(png|jpe?g|webp|gif|svg)$/i.test(url.pathname)
    ) {
      image = url.href
      return EXIT
    }
  })
  return image
}

// PSA's "0. Topic" notes are section indexes. "0.1 Topic" is a lesson.
const isOverview = (slug: string) => /(^|\/)0\.-[^/]+$/.test(slug)

export function psaSchema(
  slug: FullSlug,
  title: string,
  description: string,
  canonical: string,
  cfg: GlobalConfiguration,
  files: QuartzPluginData[],
  tree: Node,
) {
  const root = new URL("/", canonical).href
  const home = slug === "index"
  const lesson = !home && !isOverview(slug)
  const publisher = {
    "@type": "Organization",
    "@id": "https://primesystemsacademy.com/#organization",
    name: "Prime Systems Academy",
    url: "https://primesystemsacademy.com/",
  }
  const site = {
    "@type": "WebSite",
    "@id": root + "#website",
    url: root,
    name: cfg.pageTitle,
    inLanguage: cfg.locale,
    publisher: { "@id": publisher["@id"] },
  }
  const page = {
    "@type": lesson ? "WebPage" : "CollectionPage",
    "@id": canonical + "#webpage",
    name: home ? cfg.pageTitle : title,
    description,
    url: canonical,
    inLanguage: cfg.locale,
    isPartOf: { "@id": site["@id"] },
    breadcrumb: home ? undefined : { "@id": canonical + "#breadcrumb" },
  }
  const graph: object[] = [publisher, site, page]
  if (!home) {
    // Follow the library's published overview pages, skipping noindex folder listings.
    const trail = [{ name: "Home", item: root }]
    const segments = slug.split("/")
    for (let i = 1; i < segments.length; i++) {
      const prefix = segments.slice(0, i).join("/") + "/"
      const parent = files.find(
        (f) => f.slug?.startsWith(prefix + "0.-") && !f.slug.slice(prefix.length).includes("/"),
      )
      if (parent?.slug && parent.slug !== slug && parent.frontmatter?.title) {
        trail.push({
          name: parent.frontmatter.title,
          item: new URL(simplifySlug(parent.slug), root).href,
        })
      }
    }
    trail.push({ name: title, item: canonical })
    graph.push({
      "@type": "BreadcrumbList",
      "@id": canonical + "#breadcrumb",
      itemListElement: trail.map((crumb, i) => ({
        "@type": "ListItem",
        position: i + 1,
        ...crumb,
      })),
    })
  }
  if (lesson) {
    // Syncer timestamps describe vault file operations, not publication history.
    graph.push({
      "@type": "Article",
      "@id": canonical + "#article",
      headline: title,
      description,
      url: canonical,
      inLanguage: cfg.locale,
      mainEntityOfPage: { "@id": page["@id"] },
      publisher: { "@id": publisher["@id"] },
      image: illustration(tree, canonical),
    })
  }
  // Keep author-provided metadata inside a single inert script element.
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replaceAll(
    "<",
    "\\u003c",
  )
}
