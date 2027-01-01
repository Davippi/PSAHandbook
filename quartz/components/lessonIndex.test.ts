import test from "node:test"
import assert from "node:assert/strict"
import type { Element, Root } from "hast"
import { VFile } from "vfile"
import { prepareReading, publicationOrder } from "./lessonIndex"
import type { ProcessedContent } from "../plugins/vfile"
import type { FullSlug, FilePath, SimpleSlug } from "../util/path"

function note(slug: string, links: string[] = []): ProcessedContent {
  const file = new VFile()
  file.data.slug = slug as FullSlug
  file.data.relativePath = (slug + ".md") as FilePath
  file.data.links = links as SimpleSlug[]
  file.data.frontmatter = { title: slug }
  return [{ type: "root", children: [] }, file]
}

test("new publications move ahead of edits, overviews and removed notes are excluded", async () => {
  const files = ["index", "AC/0.-Guide", "AC/1", "AC/2", "AC/3"].map((s) => note(s)[1].data)
  files[2].frontmatter!.modified = "2026-12-31"
  files[4].frontmatter!.created = "2023-01-01"
  const history = await publicationOrder(files, ["AC/2", "AC/1", "AC/retired"])
  assert.deepEqual(history, ["AC/3", "AC/2", "AC/1"])
  assert.deepEqual(
    files[0].latestLessons?.map((f) => f.slug),
    history,
  )
  assert.deepEqual(await publicationOrder(files, history), history)
})

test("natural order, subject boundaries, related links and backlinks", () => {
  const data = [
    note("AC/2", ["AC/9", "AC/12", "AC/missing"]),
    note("AC/10"),
    note("AC/9"),
    note("AC/12"),
    note("DC/1", ["AC/2"]),
  ]
  prepareReading(data)
  const read = data[0][1].data.reading!
  assert.equal(read.steps.prev, undefined)
  assert.equal(read.steps.next?.target.slug, "AC/9")
  assert.equal(data[2][1].data.reading?.steps.next?.target.slug, "AC/10")
  assert.equal(data[3][1].data.reading?.steps.next, undefined)
  assert.deepEqual(
    read.related.map((f) => f.slug),
    ["AC/12", "DC/1"],
  )
  assert.doesNotThrow(() => JSON.stringify(data.map(([, f]) => f.data)))
})

for (const split of [true, false]) {
  test("preserve an authored destination and replace the callout once, split=" + split, () => {
    const data = [note("AC/1"), note("AC/2"), note("AC/3")]
    const tree: Root = data[0][0]
    const text = (value: string) => ({ type: "text" as const, value })
    const link: Element = {
      type: "element",
      tagName: "a",
      properties: { "data-slug": "AC/3", href: "./3" },
      children: [text("Third")],
    }
    tree.children.push({
      type: "element",
      tagName: "blockquote",
      properties: { "data-callout": "info" },
      children: [
        text(split ? "Next lesson " : "Next lesson ➡️ "),
        link,
        ...(split ? [text("➡️")] : []),
      ],
    })
    const cleaned = prepareReading(data)
    assert.equal(cleaned.get(tree)?.children.length, 0)
    assert.equal(tree.children.length, 1)
    assert.equal(data[0][1].data.reading?.steps.next?.target.slug, "AC/3")
  })
}
