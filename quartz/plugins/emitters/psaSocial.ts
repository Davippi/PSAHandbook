import { createHash } from "node:crypto"
import { resolve } from "node:path"
import sharp from "sharp"
import { escapeHTML } from "../../util/escape"
import type { FullSlug } from "../../util/path"
import type { QuartzEmitterPlugin } from "../types"
import type { QuartzPluginData } from "../vfile"
import { write } from "./helpers"

export const libraryTitle = "Electrical Reference Library"
export const width = 1200,
  height = 630

// First six tiles in tools/social/illustrations.png follow the main subject folders.
const subjects = [
  "Electrical Theory",
  "Equipment and Apparatus",
  "Math for Electricians",
  "Physics",
  "Test Procedures",
  "Tools and Equipment",
]

// The remaining tiles show a tower, resistors, oscilloscope and microchip.
function artwork(subject: number, section: string) {
  if (subject < 0) return 6
  if (subject !== 0) return subject
  if (section === "B.-Analyzing-Circuits") return 7
  if (["C.-AC-Fundamentals", "D.-AC-Circuit-Analysis"].includes(section)) return 8
  if (section === "E.-Digital-and-Embedded-Systems") return 9
  if (section === "F.-Power-Systems-and-Protection") return 6
  return subject
}

export function socialCard(file: QuartzPluginData) {
  // Generated listings and errors share the library cover.
  const slug = file.relativePath && file.slug !== "404" ? file.slug : "index"
  const title = slug === "index" ? libraryTitle : file.frontmatter?.title || libraryTitle
  const [folder, section] = (slug ?? "").split("/")
  const subjectIndex = subjects.findIndex((s) => s.replaceAll(" ", "-") === folder)
  const tile = artwork(subjectIndex, section)
  const heading = title.replace(/^\d+(?:\.\d+)*\.?\s+/, "").trim() || title
  const subject = subjects[subjectIndex]
  const category = !subject || heading === subject ? "PSA Library" : subject
  const number = title.match(/^(\d+(?:\.\d+)*)\.?\s+/)?.[1]
  const label = number && number !== "0" ? category + "  /  " + number : category
  // Stable on routine syncs. Bump the design version when replacing the artwork.
  const id = createHash("sha256")
    .update(JSON.stringify([slug, title, label, tile]))
    .digest("hex")
    .slice(0, 20)
  const path = ("static/social/v1-" + id) as FullSlug
  return { path, tile, label, heading, alt: heading + " | " + label + " | Prime Systems Academy" }
}

const fontfile = resolve("tools/social/Manrope_700Bold.ttf")
async function textLayer(
  text: string,
  size: number,
  color: string,
  maxWidth: number,
  tracking = 0,
) {
  const markup =
    '<span foreground="' +
    color +
    '" letter_spacing="' +
    tracking +
    '">' +
    escapeHTML(text) +
    "</span>"
  return sharp({
    text: {
      text: markup,
      font: "Manrope Bold " + size,
      fontfile,
      width: maxWidth,
      wrap: "word",
      rgba: true,
      dpi: 72,
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true })
}

async function background(tile: number) {
  const art = await sharp("tools/social/illustrations.png")
    .extract({ left: (tile % 5) * 444, top: Math.floor(tile / 5) * 444, width: 444, height: 444 })
    .extend({ top: 93, bottom: 93, left: 95, right: 27, extendWith: "copy" })
    .png()
    .toBuffer()
  const logo = await sharp("quartz/static/psa/white-logo.png").resize(362).png().toBuffer()
  const domain = await textLayer("docs.primesystemsacademy.com", 24, "#bfd1e7", 550)
  const frame = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
    <path fill="#387ddd" d="M0 0 H750 L653 630 H0Z"/>
    <path fill="#0a102b" d="M0 0 H742 L645 630 H0Z"/>
    <path stroke="#365074" stroke-width="2" d="M64 508 H605"/>
    </svg>`)
  return sharp({ create: { width, height, channels: 3, background: "#090d27" } })
    .composite([
      { input: art, left: width - 566, top: 0 },
      { input: frame, left: 0, top: 0 },
      { input: logo, left: 58, top: 49 },
      { input: domain.data, left: 64, top: 545 },
    ])
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
}

async function render(
  card: ReturnType<typeof socialCard>,
  base: Awaited<ReturnType<typeof background>>,
) {
  const category = await textLayer(card.label.toUpperCase(), 22, "#82d7ff", 552, 2000)
  if (category.info.height > 35) console.warn("Long sharing label:", card.label)
  const title = card.heading.replace(/\s+/g, " ")
  let layer
  for (const size of [76, 68, 60, 54, 48, 43, 38, 34, 30, 26]) {
    layer = await textLayer(title, size, "#ffffff", 560)
    if (layer.info.width <= 562 && layer.info.height <= 256) break
  }
  if (!layer || layer.info.width > 564 || layer.info.height > 260) {
    console.warn("Oversize sharing title:", title)
    layer = await textLayer(libraryTitle, 60, "#ffffff", 560)
  }
  const top = Math.round(304 - (category.info.height + 28 + layer.info.height) / 2)
  return sharp(base.data, { raw: base.info })
    .composite([
      { input: category.data, left: 65, top },
      { input: layer.data, left: 64, top: top + category.info.height + 28 },
    ])
    .png({ compressionLevel: 5 })
    .toBuffer()
}

export const PSASocial: QuartzEmitterPlugin = () => ({
  name: "PSASocial",
  async *emit(ctx, content) {
    const bases = new Map<number, Awaited<ReturnType<typeof background>>>()
    for (const [, file] of content) {
      const card = socialCard(file.data)
      let base = bases.get(card.tile)
      if (!base) {
        base = await background(card.tile)
        bases.set(card.tile, base)
      }
      yield write({ ctx, slug: card.path, ext: ".png", content: await render(card, base) })
    }
  },
})
