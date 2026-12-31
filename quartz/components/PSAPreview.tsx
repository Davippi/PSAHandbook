import { QuartzComponent, QuartzComponentConstructor } from "./types"
export default (() => {
  const PreviewNotice: QuartzComponent = () => <div class="psa-preview-notice">
    <span class="psa-preview-dot"></span> Migration staging · Not indexed
  </div>
  return PreviewNotice
}) satisfies QuartzComponentConstructor
