const systemTheme = window.matchMedia("(prefers-color-scheme: dark)")
type Theme = "light" | "dark"

function preferredTheme(): Theme {
  try {
    const saved = localStorage.getItem("theme")
    if (saved === "light" || saved === "dark") return saved
  } catch {}
  return systemTheme.matches ? "dark" : "light"
}

function setTheme(theme: Theme) {
  if (document.documentElement.getAttribute("saved-theme") === theme) return
  document.documentElement.setAttribute("saved-theme", theme)
  const event: CustomEventMap["themechange"] = new CustomEvent("themechange", {
    detail: { theme },
  })
  document.dispatchEvent(event)
}

function syncTheme() {
  setTheme(preferredTheme())
}

// Share the preference with the topic map, including tabs restored with Back.
document.documentElement.setAttribute("saved-theme", preferredTheme())
systemTheme.addEventListener("change", syncTheme)
window.addEventListener("pageshow", syncTheme)
window.addEventListener("storage", (e) => {
  if (e.key === "theme" || e.key === null) syncTheme()
})

document.addEventListener("nav", () => {
  const switchTheme = () => {
    const next = document.documentElement.getAttribute("saved-theme") === "dark" ? "light" : "dark"
    setTheme(next)
    try {
      localStorage.setItem("theme", next)
    } catch {}
  }

  for (const darkmodeButton of document.getElementsByClassName("darkmode")) {
    darkmodeButton.addEventListener("click", switchTheme)
    window.addCleanup(() => darkmodeButton.removeEventListener("click", switchTheme))
  }
})
