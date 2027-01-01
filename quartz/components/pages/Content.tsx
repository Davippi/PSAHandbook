import { ComponentChildren } from "preact"
import type { Root } from "hast"
import { htmlToJsx } from "../../util/jsx"
import { resolveRelative } from "../../util/path"
import { QuartzComponent, QuartzComponentConstructor, QuartzComponentProps } from "../types"
import style from "../styles/lessonNavigation.scss"

const Content: QuartzComponent = ({ fileData, tree }: QuartzComponentProps) => {
  const root = tree as Root
  const render = (children: Root["children"]) =>
    htmlToJsx(fileData.filePath!, { ...root, children } as Root) as ComponentChildren
  const classes: string[] = fileData.frontmatter?.cssclasses ?? []
  const classString = ["popover-hint", ...classes].join(" ")
  const latest = fileData.latestLessons
  const reading = fileData.reading
  const slug = fileData.slug!
  const intro = root.children.findIndex((n) => n.type === "element" && n.tagName === "h2")
  const split = intro < 0 ? root.children.length : intro

  return (
    <>
      <article class={classString}>
        {latest?.length ? (
          <>
            {render(root.children.slice(0, split))}
            <a class="psa-map-card" href="/map" data-router-ignore data-no-popover="true">
              <span class="psa-map-copy">
                <strong>Interactive topic map</strong>
                <span>Expand a subject or search for a lesson.</span>
                <span class="psa-map-action">Open map <span aria-hidden="true">→</span></span>
              </span>
              <img class="map-day"
                src="/static/psa/topic-map.webp"
                alt="PSA Library tree with Equipment and Apparatus expanded"
                width="1050"
                height="642"
                decoding="async"
                loading="lazy"
              />
              <img class="map-night"
                src="/static/psa/topic-map-dark.webp"
                alt="PSA Library tree with Equipment and Apparatus expanded"
                width="1050"
                height="642"
                decoding="async"
                loading="lazy"
              />
            </a>
            <section class="psa-latest" aria-labelledby="latest-published-articles">
              <h2 id="latest-published-articles">Latest published articles</h2>
              <ul>
                {latest.map((f) => (
                  <li>
                    <a class="internal" data-slug={f.slug} href={resolveRelative(slug, f.slug)}>
                      <span>{f.frontmatter!.title}</span>
                      <small>
                        {f
                          .relativePath!.split("/")
                          .at(-2)
                          ?.replace(/^(?:\d+|[A-Z])\. /, "")}
                      </small>
                      <span aria-hidden="true">›</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
            {render(root.children.slice(split))}
          </>
        ) : (
          render(root.children)
        )}
      </article>
      {reading && (
        <div class="psa-reading">
          {reading.completion && <p>{reading.completion}</p>}
          <nav aria-label="Lesson navigation">
            {(["prev", "next"] as const).map((dir) => {
              const step = reading.steps[dir]
              if (!step) return null
              const { target, text, label, anchor } = step
              return (
                <a
                  class="internal"
                  data-slug={target.slug}
                  data-direction={dir}
                  rel={/^(previous|next) lesson$/i.test(label) ? dir : undefined}
                  href={resolveRelative(slug, target.slug) + (anchor ?? "")}
                >
                  <small>{label}</small>
                  <span class="psa-destination">
                    <svg
                      viewBox="0 0 24 24"
                      width="19"
                      height="19"
                      stroke="currentColor"
                      fill="none"
                      stroke-width="2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path d={dir === "prev" ? "M20 12H4m7-7-7 7 7 7" : "M4 12H20m-7-7 7 7-7 7"} />
                    </svg>
                    <span>{text}</span>
                  </span>
                </a>
              )
            })}
          </nav>
          {reading.related.length > 0 && (
            <section aria-labelledby="related-articles">
              <h2 id="related-articles">Related articles</h2>
              <ul>
                {reading.related.map((f) => (
                  <li>
                    <a class="internal" data-slug={f.slug} href={resolveRelative(slug, f.slug)}>
                      {f.frontmatter!.title}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </>
  )
}
Content.css = style
export default (() => Content) satisfies QuartzComponentConstructor
