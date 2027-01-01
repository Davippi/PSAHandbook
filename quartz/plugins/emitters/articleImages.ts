import sharp from "sharp"
import { mkdir } from "node:fs/promises"
import path from "node:path"
import type { Element } from "hast"
import { visit } from "unist-util-visit"
import type { BuildCtx } from "../../util/ctx"
import { slugifyFilePath } from "../../util/path"
import type { ProcessedContent } from "../vfile"

// Only these exact remote variants have known dimensions. Never download URLs from notes.
const base = "https://ik.imagekit.io/uzamydxgo/psa/wp-content/uploads/"
const remote = new Map([
  [base + "2025/11/chatgpt-image-nov-1-2025-07_58_58-pm-1024x683.png?tr=w-640", [640, 427]],
  [base + "2024/12/nicet-ii-exam-unofficial-1024x768.jpg?tr=w-640", [640, 480]],
  [base + "2025/12/community-mockup-scaled-e1764740122365.png?tr=w-640", [640, 354]],
])
const corona = "0. Private/Attachments/Corona Discharge Glow.png"

export async function prepareImages(ctx: BuildCtx, content: ProcessedContent[]) {
  const output = path.join(ctx.argv.output, "static/psa")
  await mkdir(output, { recursive: true })
  await sharp("quartz/static/psa/SF6 Switchgear in Substation.png")
    .webp({ quality: 82 })
    .toFile(path.join(output, "switchgear.webp"))
  const files = new Map<string, string>()
  for (const file of ctx.allFiles) {
    if (/\.(png|jpe?g|gif|webp)$/i.test(file)) files.set(slugifyFilePath(file), file)
  }
  const sizes = new Map(remote)
  const variants: string[] = []
  for (const [tree, file] of content) {
    if (!file.data.slug) continue
    const images: Element[] = []
    visit(tree, "element", (node) => {
      if (node.tagName === "img") images.push(node)
    })
    for (const [position, image] of images.entries()) {
      const p = image.properties
      if (typeof p.src !== "string") continue
      const resource = new URL(p.src, "https://quartz.invalid/" + file.data.slug)
      const slug =
        resource.origin === "https://quartz.invalid"
          ? decodeURIComponent(resource.pathname.slice(1))
          : p.src
      const source = files.get(slug)
      if (source && !sizes.has(slug)) {
        const input = path.join(ctx.argv.directory, source)
        const { width, height } = await sharp(input).metadata()
        if (width && height) sizes.set(slug, [width, height])
        if (source === corona && width) {
          for (const w of [640, 1280, 1920].filter((w) => w <= width)) {
            const name = "corona-" + w + ".webp"
            await sharp(input)
              .resize({ width: w })
              .webp({ quality: 88 })
              .toFile(path.join(output, name))
            variants.push("/static/psa/" + name + " " + w + "w")
          }
        }
      }
      const dimensions = sizes.get(slug)
      if (dimensions) {
        const [width, height] = dimensions
        const specifiedW = Number(p.width) > 0
        const specifiedH = Number(p.height) > 0
        if (!specifiedW)
          p.width = specifiedH ? Math.round((Number(p.height) * width) / height) : width
        if (!specifiedH)
          p.height = specifiedW ? Math.round((Number(p.width) * height) / width) : height
      }
      if (source === corona && variants.length) {
        p.srcSet = variants.join(", ")
        p.sizes = "(max-width: 800px) 100vw, (max-width: 1200px) 70vw, 800px"
      }
      // Keep lead images eager. The home page starts with a CSS cover before its resource cards.
      p.loading ??= position === 0 && file.data.slug !== "index" ? "eager" : "lazy"
    }
  }
}
