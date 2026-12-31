import { visit } from "unist-util-visit"
import { FullSlug, simplifySlug, slugifyFilePath } from "../util/path"
import { BuildCtx } from "../util/ctx"
import { PerfTimer } from "../util/perf"
import { ProcessedContent } from "../plugins/vfile"

export function filterContent(ctx: BuildCtx, content: ProcessedContent[]): ProcessedContent[] {
  const { cfg, argv } = ctx
  const perf = new PerfTimer()
  const initialLength = content.length
  for (const plugin of cfg.plugins.filters) {
    const updatedContent = content.filter((item) => plugin.shouldPublish(ctx, item))

    if (argv.verbose) {
      const diff = content.filter((x) => !updatedContent.includes(x))
      for (const file of diff) {
        console.log(`[filter:${plugin.name}] ${file[1].data.slug}`)
      }
    }

    content = updatedContent
  }

  console.log(`Filtered out ${initialLength - content.length} files in ${perf.timeSince()}`)
  disableUnpublishedLinks(ctx, content)
  return content
}

// Work on the rendered trees only. A fresh build restores the original link
// (including its label and fragment) as soon as the destination is published.
function disableUnpublishedLinks(ctx: BuildCtx, content: ProcessedContent[]) {
  const available = new Set<string>()
  for (const [, file] of content) {
    available.add(file.data.slug!)
    for (const alias of file.data.aliases ?? []) available.add(alias)
  }
  for (const path of ctx.allFiles) {
    if (!path.endsWith(".md")) available.add(slugifyFilePath(path))
  }

  let count = 0
  for (const [tree, file] of content) {
    const missing = new Set<string>()
    visit(tree, "element", (node) => {
      if (node.tagName !== "a" || node.properties.dataPsaWikilink !== "1") return
      delete node.properties.dataPsaWikilink
      const target = node.properties["data-slug"]
      if (typeof target !== "string" || available.has(target)) return

      node.tagName = "span"
      node.properties = {}
      missing.add(simplifySlug(target as FullSlug))
      count++
    })
    // Keep unpublished destinations out of the graph and backlinks too.
    if (missing.size) file.data.links = file.data.links?.filter((link) => !missing.has(link))
  }
  if (count) console.log(`Rendered ${count} unpublished wikilinks as text`)
}
