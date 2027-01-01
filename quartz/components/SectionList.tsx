import type { BuildTimeTrieData } from "../util/ctx"
import type { FileTrieNode } from "../util/fileTrie"
import { resolveRelative } from "../util/path"
import { overviewOf, sectionOrder } from "../util/sections"

type SectionNode = FileTrieNode<BuildTimeTrieData>

// The published trie excludes drafts, unlinked media and placeholder wikilinks.
function destination(node: SectionNode) {
  return node.isFolder && !node.data ? (overviewOf(node) ?? node) : node
}

export function SectionList({ folder, parent }: { folder: SectionNode; parent?: SectionNode }) {
  const overview = overviewOf(folder)
  const entries = folder.children.filter((n) => n !== overview).sort(sectionOrder)
  const sections = entries.filter((n) => n.isFolder)
  const lessons = entries.filter((n) => !n.isFolder)
  const siblings = parent?.children.filter((n) => n.isFolder).sort(sectionOrder) ?? []
  const index = siblings.indexOf(folder)
  const prev = siblings[index - 1]
  const next = siblings[index + 1]

  function group(label: string, nodes: SectionNode[]) {
    if (!nodes.length) return null
    return (
      <section>
        <h2>
          {label} <span>({nodes.length})</span>
        </h2>
        <ol>
          {nodes.map((node) => {
            const target = destination(node)
            const summary = target.data?.frontmatter?.description
            const count = node.children.length
            return (
              <li>
                <a href={resolveRelative(folder.slug, target.slug)}>
                  <span>
                    <strong>{node.displayName}</strong>
                    {summary ? (
                      <small>{summary}</small>
                    ) : (
                      node.isFolder && (
                        <small>
                          {count}{" "}
                          {node.children.some((n) => n.isFolder)
                            ? "sections"
                            : count === 1
                              ? "lesson"
                              : "lessons"}
                        </small>
                      )
                    )}
                  </span>
                  <span aria-hidden="true">›</span>
                </a>
              </li>
            )
          })}
        </ol>
      </section>
    )
  }

  return (
    <div class="psa-section-list popover-hint">
      {overview && (
        <a class="psa-overview" href={resolveRelative(folder.slug, overview.slug)}>
          <span>Section overview</span>
          <strong>{overview.displayName}</strong>
          {overview.data?.frontmatter?.description && (
            <small>{overview.data.frontmatter.description}</small>
          )}
        </a>
      )}
      {group("Sections", sections)}
      {group("Lessons", lessons)}
      {(prev || next) && (
        <nav aria-label="Adjacent sections">
          {prev && (
            <a rel="prev" href={resolveRelative(folder.slug, destination(prev).slug)}>
              <small>← Previous section</small>
              {prev.displayName}
            </a>
          )}
          {next && (
            <a rel="next" href={resolveRelative(folder.slug, destination(next).slug)}>
              <small>Next section →</small>
              {next.displayName}
            </a>
          )}
        </nav>
      )}
    </div>
  )
}
