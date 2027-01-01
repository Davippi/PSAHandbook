import { QuartzComponent, QuartzComponentProps, QuartzComponentConstructor } from "./types"
import { pathToRoot } from "../util/path"

// @ts-ignore Quartz bundles inline scripts as strings
import analytics from "./scripts/psaAnalytics.inline"

export default (() => {
  const Footer: QuartzComponent = ({ fileData }: QuartzComponentProps) => {
    const root = pathToRoot(fileData.slug!)
    return (
      <footer class="psa-footer" aria-label="PSA Library footer">
        <a class="psa-footer-tab" hidden href="#psa-resources" data-router-ignore>
          Free study resources <span aria-hidden="true">↓</span>
        </a>
        <div class="psa-footer-inner">
          <div class="psa-footer-grid">
            <div class="psa-footer-brand">
              <a class="psa-footer-logo" href="https://primesystemsacademy.com/">
                <img
                  src={root + "/static/psa/white-logo.png"}
                  alt="Prime Systems Academy"
                  width="3464"
                  height="573"
                />
              </a>
              <p>Free electrical references, diagrams, and worked examples.</p>
            </div>
            <nav aria-label="Prime Systems Academy resources">
              <h2>Keep learning with PSA</h2>
              <ul>
                <li>
                  <a href="https://primesystemsacademy.com/calculators/">Calculators</a>
                </li>
                <li>
                  <a href="https://primesystemsacademy.com/courses/">Courses</a>
                </li>
                <li>
                  <a href="https://primesystemsacademy.com/exams/">Practice exams</a>
                </li>
              </ul>
            </nav>
            <div>
              <h2>Free study resources</h2>
              <p>Choose a workbook, cram sheet, or practice quiz from Prime Systems Academy.</p>
              <a
                id="psa-resources"
                class="psa-footer-button"
                href="https://primesystemsacademy.com/free-resources/"
              >
                Explore free resources <span aria-hidden="true">↗</span>
              </a>
            </div>
          </div>
          <div class="psa-footer-strip">
            <button type="button" id="psa-settings" aria-controls="psa-consent" hidden>
              Cookie preferences
            </button>
            <a href="#quartz-root" data-router-ignore class="psa-footer-to-top">
              Back to top <span aria-hidden="true">↑</span>
            </a>
          </div>
        </div>
        <section hidden id="psa-consent" aria-label="Library analytics" tabIndex={-1}>
          <strong class="psa-status">Library analytics is off.</strong>
          <p>
            Can we use Google Analytics cookies to measure which pages and links readers use?
            You can change your choice in the footer.{" "}
            <a href="https://primesystemsacademy.com/privacy-policy/">Privacy policy</a>
          </p>
          <div>
            <button type="button" data-analytics="no">Decline</button>
            <button type="button" data-analytics="yes">Allow analytics</button>
          </div>
        </section>
      </footer>
    )
  }

  Footer.afterDOMLoaded = `
    document.addEventListener("nav", () => {
      const footer = document.querySelector("footer.psa-footer")
      const tab = footer?.querySelector(".psa-footer-tab")
      if (!tab) return
      const observer = new IntersectionObserver(([entry]) => {
        tab.hidden = entry.isIntersecting
      })
      observer.observe(footer)
      window.addCleanup(() => observer.disconnect())
    })
  `
  if (process.env.PSA_BUILD_MODE === "production") Footer.afterDOMLoaded += "\n" + analytics
  return Footer
}) satisfies QuartzComponentConstructor
