import { QuartzComponent, QuartzComponentProps, QuartzComponentConstructor } from "./types"
import { pathToRoot } from "../util/path"

export default (() => {
  const PSABrand: QuartzComponent = ({ fileData }: QuartzComponentProps) => {
    const root = pathToRoot(fileData.slug!)
    return <div class="psa-brand">
      <a class="psa-brand-link" href={root} aria-label="PSA Library home">
        <img class="logo-day" src={root + "/static/psa/dark-logo.png"} alt="Prime Systems Academy" />
        <img class="logo-night" src={root + "/static/psa/white-logo.png"} alt="Prime Systems Academy" />
      </a>
      <div class="psa-brand-label">Electrical Reference Library</div>
      {process.env.PSA_BUILD_MODE !== "production" && <a class="psa-live-link" href="https://docs.primesystemsacademy.com/">Visit current library</a>}
    </div>
  }
  return PSABrand
}) satisfies QuartzComponentConstructor
