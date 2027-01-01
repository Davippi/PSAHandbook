import { QuartzComponent, QuartzComponentProps, QuartzComponentConstructor } from "./types"
import { pathToRoot } from "../util/path"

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
            <a href="#quartz-root" data-router-ignore class="psa-footer-to-top">
              Back to top <span aria-hidden="true">↑</span>
            </a>
          </div>
        </div>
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
  return Footer
}) satisfies QuartzComponentConstructor
