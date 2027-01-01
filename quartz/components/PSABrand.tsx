import { QuartzComponent, QuartzComponentProps, QuartzComponentConstructor } from "./types"
import { pathToRoot } from "../util/path"

export default (() => {
  const PSABrand: QuartzComponent = ({ fileData }: QuartzComponentProps) => {
    const root = pathToRoot(fileData.slug!)
    return (
      <div class="psa-brand">
        <a
          class="psa-brand-link"
          href="https://primesystemsacademy.com/"
          aria-label="Prime Systems Academy"
        >
          <img
            class="logo-day"
            src={root + "/static/psa/dark-logo.png"}
            alt="Prime Systems Academy"
          />
          <img
            class="logo-night"
            src={root + "/static/psa/white-logo.png"}
            alt="Prime Systems Academy"
          />
        </a>
        <nav class="psa-brand-nav" aria-label="Library and community">
          <a
            class="psa-library-home"
            href="/"
            aria-current={fileData.slug === "index" ? "page" : undefined}
          >
            PSA Library
          </a>
          <a
            class="psa-community"
            href="https://primesystemsacademy.com/portal/space/psalibrarydiscussion/home"
          >
            Community Portal
          </a>
        </nav>
      </div>
    )
  }
  return PSABrand
}) satisfies QuartzComponentConstructor
