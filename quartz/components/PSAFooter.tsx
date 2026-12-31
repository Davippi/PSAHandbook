import { QuartzComponent, QuartzComponentProps, QuartzComponentConstructor } from "./types"
import { pathToRoot } from "../util/path"
export default (() => {
 const Footer: QuartzComponent = ({ fileData }: QuartzComponentProps) => {
  const root=pathToRoot(fileData.slug!)
  return <footer class="psa-footer">
    <div class="psa-footer-brand"><img src={root+"/static/psa/white-logo.png"} alt="Prime Systems Academy" /><p>Electrical knowledge for the people who keep power systems working.</p></div>
    <div class="psa-footer-links"><a href={root}>Reference library</a><a href="https://primesystemsacademy.com/courses/">Courses</a><a href="https://primesystemsacademy.com/exams/">Practice exams</a><a href="https://primesystemsacademy.com/portal">Community</a></div>
    {process.env.PSA_BUILD_MODE !== "production" && <div class="psa-footer-disclaimer">Migration staging · Production remains on Obsidian Publish.</div>}
  </footer>
 }
 return Footer
}) satisfies QuartzComponentConstructor
