// Only load the existing PSA stream on the public library after an opt-in.
// The stream already measures pushState and popstate. Do not send a second
// page_view from Quartz's nav event.
if (location.hostname === "docs.primesystemsacademy.com") {
  const stream = "G-RMWVTC1YVS"
  const key = "psa-docs-analytics-v1"
  const ga = window as unknown as {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
    [key: string]: unknown
  }
  let loaded = false
  let choice = readChoice()
  let editing = false

  function readChoice(): boolean | undefined {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null")
      if (saved?.expires > Date.now() && typeof saved.allowed === "boolean") return saved.allowed
    } catch { /* Storage may be unavailable. */ }
  }

  function blocked() {
    if ((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return true
    // Respect a refusal from the main site if its consent cookie is shared.
    const cookie = document.cookie.split("; ").find(x => x.startsWith("surecookie_user_consent_8a5edab2="))
    if (!cookie) return false
    let raw = cookie.slice(cookie.indexOf("=") + 1)
    for (let i = 0; i < 3; i++) {
      try { return JSON.parse(raw)?.preferences?.analytics !== true }
      catch {
        try { raw = decodeURIComponent(raw) } catch { return true }
      }
    }
    return true
  }

  function sync() {
    const panel = document.querySelector<HTMLElement>("#psa-consent")
    const settings = document.querySelector<HTMLButtonElement>("#psa-settings")
    if (!panel || !settings) return
    const denied = blocked()
    const enabled = !denied && choice === true
    settings.hidden = false
    panel.hidden = !editing && (choice !== undefined || denied)
    settings.setAttribute("aria-expanded", String(!panel.hidden))
    const info = panel.querySelector<HTMLElement>(".psa-status")!
    info.textContent = denied ? "Analytics is blocked by your privacy preferences." :
      enabled ? "Library analytics is on." : "Library analytics is off."
    panel.querySelector<HTMLButtonElement>("[data-analytics=yes]")!.hidden = denied
    ga["ga-disable-" + stream] = !enabled
    if (!enabled) {
      if (loaded) location.reload()
      return
    }
    if (loaded) return
    loaded = true
    // The main Google tag is also linked to Ads. Keep its advertising
    // transport (including the image fallback) off the library. Preserve
    // same-origin Quartz fetches, hosted media, and GA measurement.
    const policy = document.createElement("meta")
    policy.httpEquiv = "Content-Security-Policy"
    policy.setAttribute("spa-preserve", "")
    const sources = "'self' data: blob: https://*.primesystemsacademy.com https://primesystemsacademy.com https://ik.imagekit.io https://cdnjs.cloudflare.com https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com"
    policy.content = "connect-src " + sources + "; img-src " + sources + " https://i.ytimg.com"
    document.head.appendChild(policy)
    ga.dataLayer = ga.dataLayer || []
    ga.gtag = function () { ga.dataLayer!.push(arguments) }
    ga.gtag("consent", "default", {
      analytics_storage: "granted", ad_storage: "denied",
      ad_user_data: "denied", ad_personalization: "denied",
    })
    ga.gtag("set", "ads_data_redaction", true)
    ga.gtag("js", new Date())
    ga.gtag("config", stream, {
      allow_google_signals: false, allow_ad_personalization_signals: false,
    })
    const tag = document.createElement("script")
    tag.async = true
    tag.setAttribute("spa-preserve", "")
    tag.src = "https://www.googletagmanager.com/gtag/js?id=" + stream
    document.head.appendChild(tag)
  }

  document.addEventListener("nav", sync)
  window.addEventListener("storage", (event) => {
    if (!event.key || event.key === key) {
      choice = readChoice()
      sync()
    }
  })
  window.addEventListener("pageshow", sync)
  document.addEventListener("visibilitychange", () => { if (!document.hidden) sync() })
  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return
    if (event.target.closest("#psa-settings")) {
      editing = !editing
      sync()
      document.getElementById("psa-consent")?.focus()
      return
    }
    const button = event.target.closest<HTMLButtonElement>("#psa-consent [data-analytics]")
    if (button) {
      choice = button.dataset.analytics === "yes"
      try {
        localStorage.setItem(key, JSON.stringify({ allowed: choice, expires: Date.now() + 180 * 86400000 }))
      } catch { /* Keep the selection for this document only. */ }
      if (editing) document.getElementById("psa-settings")?.focus()
      editing = false
      sync()
      return
    }
    const a = event.target.closest<HTMLAnchorElement>("a[href]")
    if (!a || !loaded || !choice || blocked()) return
    // Fixed categories avoid recording raw search strings, IDs or query parameters.
    if (a.closest(".search") && a.classList.contains("result-card")) {
      ga.gtag?.("event", "docs_search_result_click", { send_to: stream })
    } else if (a.hostname === "primesystemsacademy.com") {
      const section = a.pathname.split("/")[1]
      const destination = ["courses", "exams", "free-resources", "calculators", "portal"].includes(section)
        ? section : section ? "other" : "home"
      ga.gtag?.("event", "docs_resource_click", {
        send_to: stream, destination, link_position: a.closest("footer") ? "footer" :
          a.closest(".sidebar") ? "sidebar" : "article",
      })
    }
  }, true)
  sync()
}
