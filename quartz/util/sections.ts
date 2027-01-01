// An overview is an immediate published "0. Topic" note. "0.1 Topic" is a lesson.
export const isOverview = (slug: string) => /(^|\/)0\.-[^/]+$/.test(slug)

export function overviewOf<T extends { isFolder: boolean; slug: string }>(folder: {
  children: T[]
}) {
  return folder.children.find((child) => !child.isFolder && isOverview(child.slug))
}

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" })
export function sectionOrder(a: { displayName: string }, b: { displayName: string }) {
  return collator.compare(a.displayName, b.displayName)
}
