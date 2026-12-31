import { PageLayout, SharedLayout } from "./quartz/cfg"
import * as Component from "./quartz/components"
import PSABrand from "./quartz/components/PSABrand"
import PSAPreview from "./quartz/components/PSAPreview"
import PSAFooter from "./quartz/components/PSAFooter"

export const sharedPageComponents: SharedLayout = {
  head: Component.Head(),
  header: process.env.PSA_BUILD_MODE === "production" ? [] : [PSAPreview()],
  afterBody: [],
  footer: PSAFooter(),
}

const navigation = () => [
  PSABrand(),
  Component.MobileOnly(Component.Spacer()),
  Component.Flex({components:[
    {Component:Component.Search(), grow:true},
    {Component:Component.Darkmode()},
    {Component:Component.ReaderMode()},
  ]}),
  Component.Explorer({title:"Browse library", folderDefaultState:"collapsed", folderClickBehavior:"collapse"}),
]
export const defaultContentPageLayout: PageLayout = {
  beforeBody: [
    Component.ConditionalRender({component:Component.Breadcrumbs(), condition: (page)=>page.fileData.slug !== "index"}),
    Component.ConditionalRender({component:Component.ArticleTitle(), condition: (page)=>page.fileData.slug !== "index"}),
  ],
  left: navigation(),
  right: [
    Component.DesktopOnly(Component.Graph({
      localGraph: { depth: 1, scale: 1, fontSize: 0.72, repelForce: 0.8, linkDistance: 76, showTags: false },
      globalGraph: { showTags: false, linkDistance: 48, repelForce: 0.8 },
    })),
    Component.DesktopOnly(Component.TableOfContents()),
    Component.Backlinks(),
  ],
}
export const defaultListPageLayout: PageLayout = {
  beforeBody: [Component.Breadcrumbs(), Component.ArticleTitle()],
  left: navigation(),
  right: [],
}
