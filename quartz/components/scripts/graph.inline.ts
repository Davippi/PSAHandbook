import type { ContentDetails } from "../../plugins/emitters/contentIndex"
import {
  SimulationNodeDatum,
  SimulationLinkDatum,
  Simulation,
  forceSimulation,
  forceManyBody,
  forceCenter,
  forceLink,
  forceCollide,
  forceRadial,
  zoomIdentity,
  select,
  drag,
  zoom,
} from "d3"
import { Text, Graphics, Application, Container, Circle } from "pixi.js"
import { Group as TweenGroup, Tween as Tweened } from "@tweenjs/tween.js"
import { removeAllChildren } from "./util"
import { FullSlug, SimpleSlug, getFullSlug, resolveRelative, simplifySlug } from "../../util/path"
import { D3Config } from "../Graph"

type GraphicsInfo = {
  color: string
  gfx: Graphics
  alpha: number
  active: boolean
}

type NodeData = {
  id: SimpleSlug
  text: string
  tags: string[]
} & SimulationNodeDatum

type SimpleLinkData = {
  source: SimpleSlug
  target: SimpleSlug
}

type LinkData = {
  source: NodeData
  target: NodeData
} & SimulationLinkDatum<NodeData>

type LinkRenderData = GraphicsInfo & {
  simulationData: LinkData
}

type NodeRenderData = GraphicsInfo & {
  simulationData: NodeData
  label: Text
}

const localStorageKey = "graph-visited"
function getVisited(): Set<SimpleSlug> {
  return new Set(JSON.parse(localStorage.getItem(localStorageKey) ?? "[]"))
}

function addToVisited(slug: SimpleSlug) {
  const visited = getVisited()
  visited.add(slug)
  localStorage.setItem(localStorageKey, JSON.stringify([...visited]))
}

type TweenNode = {
  update: (time: number) => void
  stop: () => void
}

// workaround for pixijs webgpu issue: https://github.com/pixijs/pixijs/issues/11389
async function determineGraphicsAPI(): Promise<"webgpu" | "webgl"> {
  const adapter = await navigator.gpu?.requestAdapter().catch(() => null)
  const device = adapter && (await adapter.requestDevice().catch(() => null))
  if (!device) {
    return "webgl"
  }

  const canvas = document.createElement("canvas")
  const gl =
    (canvas.getContext("webgl2") as WebGL2RenderingContext | null) ??
    (canvas.getContext("webgl") as WebGLRenderingContext | null)

  // we have to return webgl so pixijs automatically falls back to canvas
  if (!gl) {
    return "webgl"
  }

  const webglMaxTextures = gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)
  const webgpuMaxTextures = device.limits.maxSampledTexturesPerShaderStage

  return webglMaxTextures === webgpuMaxTextures ? "webgpu" : "webgl"
}

async function renderGraph(graph: HTMLElement, fullSlug: FullSlug) {
  const slug = simplifySlug(fullSlug)
  const visited = getVisited()
  removeAllChildren(graph)

  let {
    drag: enableDrag,
    zoom: enableZoom,
    depth,
    scale,
    repelForce,
    centerForce,
    linkDistance,
    fontSize,
    opacityScale,
    removeTags,
    showTags,
    focusOnHover,
    enableRadial,
  } = JSON.parse(graph.dataset["cfg"]!) as D3Config

  const data: Map<SimpleSlug, ContentDetails> = new Map(
    Object.entries<ContentDetails>(await fetchData).map(([k, v]) => [
      simplifySlug(k as FullSlug),
      v,
    ]),
  )
  const links: SimpleLinkData[] = []
  const tags: SimpleSlug[] = []
  const validLinks = new Set(data.keys())

  const tweens = new Map<string, TweenNode>()
  for (const [source, details] of data.entries()) {
    const outgoing = details.links ?? []

    for (const dest of outgoing) {
      if (validLinks.has(dest)) {
        links.push({ source: source, target: dest })
      }
    }

    if (showTags) {
      const localTags = details.tags
        .filter((tag) => !removeTags.includes(tag))
        .map((tag) => simplifySlug(("tags/" + tag) as FullSlug))

      tags.push(...localTags.filter((tag) => !tags.includes(tag)))

      for (const tag of localTags) {
        links.push({ source: source, target: tag })
      }
    }
  }

  const neighbourhood = new Set<SimpleSlug>()
  const wl: (SimpleSlug | "__SENTINEL")[] = [slug, "__SENTINEL"]
  if (depth >= 0) {
    while (depth >= 0 && wl.length > 0) {
      // compute neighbours
      const cur = wl.shift()!
      if (cur === "__SENTINEL") {
        depth--
        wl.push("__SENTINEL")
      } else {
        neighbourhood.add(cur)
        const outgoing = links.filter((l) => l.source === cur)
        const incoming = links.filter((l) => l.target === cur)
        wl.push(...outgoing.map((l) => l.target), ...incoming.map((l) => l.source))
      }
    }
  } else {
    validLinks.forEach((id) => neighbourhood.add(id))
    if (showTags) tags.forEach((tag) => neighbourhood.add(tag))
  }

  const nodes = [...neighbourhood].map((url) => {
    const text = url.startsWith("tags/") ? "#" + url.substring(5) : (data.get(url)?.title ?? url)
    return {
      id: url,
      text,
      tags: data.get(url)?.tags ?? [],
    }
  })
  const graphData: { nodes: NodeData[]; links: LinkData[] } = {
    nodes,
    links: links
      .filter((l) => neighbourhood.has(l.source) && neighbourhood.has(l.target))
      .map((l) => ({
        source: nodes.find((n) => n.id === l.source)!,
        target: nodes.find((n) => n.id === l.target)!,
      })),
  }

  const isLocalGraph = graph.classList.contains("graph-container")
  let width = graph.clientWidth || 248
  let height = graph.clientHeight || 258
  const showAllLocalLabels = isLocalGraph && graphData.nodes.length <= 9

  // Degrees stay fixed while the force layout moves.
  const radii = new Map<NodeData, number>()
  function nodeRadius(d: NodeData) {
    const cached = radii.get(d)
    if (cached !== undefined) return cached
    const numLinks = graphData.links.filter(
      (l) => l.source.id === d.id || l.target.id === d.id,
    ).length
    const r = 3 + Math.sqrt(numLinks) + (d.id === slug ? 2 : 0)
    radii.set(d, r)
    return r
  }

  // we virtualize the simulation and use pixi to actually render it
  const simulation: Simulation<NodeData, LinkData> = forceSimulation<NodeData>(graphData.nodes)
    .force("charge", forceManyBody().strength(-100 * repelForce))
    .force("center", forceCenter().strength(centerForce))
    .force("link", forceLink(graphData.links).distance(linkDistance))
    .force("collide", forceCollide<NodeData>((n) => nodeRadius(n) + (isLocalGraph ? 12 : 2)).iterations(3))

  const radius = (Math.min(width, height) / 2) * 0.8
  if (enableRadial) simulation.force("radial", forceRadial(radius).strength(0.2))

  // precompute style prop strings as pixi doesn't support css variables
  const cssVars = [
    "--secondary",
    "--tertiary",
    "--gray",
    "--light",
    "--lightgray",
    "--dark",
    "--darkgray",
    "--bodyFont",
    "--psa-graph-node",
    "--psa-graph-current",
    "--psa-graph-visited",
    "--psa-graph-edge",
    "--psa-graph-edge-active",
    "--psa-graph-label",
  ] as const
  const computedStyleMap = cssVars.reduce(
    (acc, key) => {
      acc[key] = getComputedStyle(document.documentElement).getPropertyValue(key).trim()
      return acc
    },
    {} as Record<(typeof cssVars)[number], string>,
  )

  // calculate color
  const color = (d: NodeData) => {
    const isCurrent = d.id === slug
    if (isCurrent) {
      return computedStyleMap["--psa-graph-current"]
    } else if (visited.has(d.id) || d.id.startsWith("tags/")) {
      return computedStyleMap["--psa-graph-visited"]
    } else {
      return computedStyleMap["--psa-graph-node"]
    }
  }

  let hoveredNodeId: string | null = null
  let hoveredNeighbours: Set<string> = new Set()
  const linkRenderData: LinkRenderData[] = []
  const nodeRenderData: NodeRenderData[] = []
  function updateHoverInfo(newHoveredId: string | null) {
    hoveredNodeId = newHoveredId

    if (newHoveredId === null) {
      hoveredNeighbours = new Set()
      for (const n of nodeRenderData) {
        n.active = false
      }

      for (const l of linkRenderData) {
        l.active = false
      }
    } else {
      hoveredNeighbours = new Set()
      for (const l of linkRenderData) {
        const linkData = l.simulationData
        if (linkData.source.id === newHoveredId || linkData.target.id === newHoveredId) {
          hoveredNeighbours.add(linkData.source.id)
          hoveredNeighbours.add(linkData.target.id)
        }

        l.active = linkData.source.id === newHoveredId || linkData.target.id === newHoveredId
      }

      for (const n of nodeRenderData) {
        n.active = hoveredNeighbours.has(n.simulationData.id)
      }
    }
  }

  let dragStartTime = 0
  let dragging = false

  function renderLinks() {
    tweens.get("link")?.stop()
    const tweenGroup = new TweenGroup()

    for (const l of linkRenderData) {
      let alpha = 1

      // if we are hovering over a node, we want to highlight the immediate neighbours
      // with full alpha and the rest with default alpha
      if (hoveredNodeId) {
        alpha = l.active ? 1 : 0.2
      }

      l.color = l.active ? computedStyleMap["--psa-graph-edge-active"] : computedStyleMap["--psa-graph-edge"]
      tweenGroup.add(new Tweened<LinkRenderData>(l).to({ alpha }, 200))
    }

    tweenGroup.getAll().forEach((tw) => tw.start())
    tweens.set("link", {
      update: tweenGroup.update.bind(tweenGroup),
      stop() {
        tweenGroup.getAll().forEach((tw) => tw.stop())
      },
    })
  }

  function renderLabels() {
    tweens.get("label")?.stop()
    const tweenGroup = new TweenGroup()

    const defaultScale = isLocalGraph ? 1 / Math.min(scale, currentTransform.k) : 1 / scale
    const activeScale = defaultScale * 1.1
    for (const n of nodeRenderData) {
      const nodeId = n.simulationData.id

      if (hoveredNodeId === nodeId) {
        tweenGroup.add(
          new Tweened<Text>(n.label).to(
            {
              alpha: 1,
              scale: { x: activeScale, y: activeScale },
            },
            100,
          ),
        )
      } else {
        tweenGroup.add(
          new Tweened<Text>(n.label).to(
            {
              alpha: n.label.alpha,
              scale: { x: defaultScale, y: defaultScale },
            },
            100,
          ),
        )
      }
    }

    tweenGroup.getAll().forEach((tw) => tw.start())
    tweens.set("label", {
      update: tweenGroup.update.bind(tweenGroup),
      stop() {
        tweenGroup.getAll().forEach((tw) => tw.stop())
      },
    })
  }

  function renderNodes() {
    tweens.get("hover")?.stop()

    const tweenGroup = new TweenGroup()
    for (const n of nodeRenderData) {
      let alpha = 1

      // if we are hovering over a node, we want to highlight the immediate neighbours
      if (hoveredNodeId !== null && focusOnHover) {
        alpha = n.active ? 1 : 0.2
      }

      tweenGroup.add(new Tweened<Graphics>(n.gfx, tweenGroup).to({ alpha }, 200))
    }

    tweenGroup.getAll().forEach((tw) => tw.start())
    tweens.set("hover", {
      update: tweenGroup.update.bind(tweenGroup),
      stop() {
        tweenGroup.getAll().forEach((tw) => tw.stop())
      },
    })
  }

  function renderPixiFromD3() {
    renderNodes()
    renderLinks()
    renderLabels()
  }

  tweens.forEach((tween) => tween.stop())
  tweens.clear()

  const pixiPreference = await determineGraphicsAPI()
  const app = new Application()
  await app.init({
    width,
    height,
    antialias: true,
    autoStart: false,
    autoDensity: true,
    backgroundAlpha: 0,
    preference: pixiPreference,
    resolution: window.devicePixelRatio,
    eventMode: "static",
  })
  graph.appendChild(app.canvas)

  const stage = app.stage
  stage.interactive = false

  const labelsContainer = new Container<Text>({ zIndex: 3, isRenderGroup: true })
  const nodesContainer = new Container<Graphics>({ zIndex: 2, isRenderGroup: true })
  const linkContainer = new Container<Graphics>({ zIndex: 1, isRenderGroup: true })
  stage.addChild(nodesContainer, labelsContainer, linkContainer)

  for (const n of graphData.nodes) {
    const nodeId = n.id

    const label = new Text({
      interactive: false,
      eventMode: "none",
      text: n.text,
      alpha: showAllLocalLabels || nodeId === slug ? 1 : 0,
      anchor: { x: 0.5, y: 0 },
      style: {
        fontSize: fontSize * 15,
        fill: computedStyleMap["--psa-graph-label"],
        wordWrap: isLocalGraph,
        wordWrapWidth: 112,
        align: "center",
        fontFamily: computedStyleMap["--bodyFont"],
      },
      resolution: window.devicePixelRatio * 4,
    })
    label.scale.set(1 / scale)

    let oldLabelOpacity = 0
    const isTagNode = nodeId.startsWith("tags/")
    const gfx = new Graphics({
      interactive: true,
      label: nodeId,
      eventMode: "static",
      hitArea: new Circle(0, 0, nodeRadius(n)),
      cursor: "pointer",
    })
      .circle(0, 0, nodeRadius(n))
      .fill({ color: isTagNode ? computedStyleMap["--light"] : color(n) })
      .on("pointerover", (e) => {
        updateHoverInfo(e.target.label)
        oldLabelOpacity = label.alpha
        if (!dragging) {
          renderPixiFromD3()
        }
      })
      .on("pointerleave", () => {
        updateHoverInfo(null)
        label.alpha = oldLabelOpacity
        if (!dragging) {
          renderPixiFromD3()
        }
      })

    if (isTagNode) {
      gfx.stroke({ width: 2, color: computedStyleMap["--tertiary"] })
    }

    nodesContainer.addChild(gfx)
    labelsContainer.addChild(label)

    const nodeRenderDatum: NodeRenderData = {
      simulationData: n,
      gfx,
      label,
      color: color(n),
      alpha: 1,
      active: false,
    }

    nodeRenderData.push(nodeRenderDatum)
  }

  for (const l of graphData.links) {
    const gfx = new Graphics({ interactive: false, eventMode: "none" })
    linkContainer.addChild(gfx)

    const linkRenderDatum: LinkRenderData = {
      simulationData: l,
      gfx,
      color: computedStyleMap["--psa-graph-edge"],
      alpha: 1,
      active: false,
    }

    linkRenderData.push(linkRenderDatum)
  }

  let currentTransform = zoomIdentity
  let autoFit = enableZoom
  let resizeObserver: ResizeObserver | undefined
  if (enableDrag) {
    select<HTMLCanvasElement, NodeData | undefined>(app.canvas).call(
      drag<HTMLCanvasElement, NodeData | undefined>()
        .container(() => app.canvas)
        .subject(() => graphData.nodes.find((n) => n.id === hoveredNodeId))
        .on("start", function dragstarted(event) {
          autoFit = false
          if (!event.active) simulation.alphaTarget(1).restart()
          event.subject.fx = event.subject.x
          event.subject.fy = event.subject.y
          event.subject.__initialDragPos = {
            x: event.subject.x,
            y: event.subject.y,
            fx: event.subject.fx,
            fy: event.subject.fy,
          }
          dragStartTime = Date.now()
          dragging = true
        })
        .on("drag", function dragged(event) {
          const initPos = event.subject.__initialDragPos
          event.subject.fx = initPos.x + (event.x - initPos.x) / currentTransform.k
          event.subject.fy = initPos.y + (event.y - initPos.y) / currentTransform.k
        })
        .on("end", function dragended(event) {
          if (!event.active) simulation.alphaTarget(0)
          event.subject.fx = null
          event.subject.fy = null
          dragging = false

          // if the time between mousedown and mouseup is short, we consider it a click
          if (Date.now() - dragStartTime < 500) {
            const node = graphData.nodes.find((n) => n.id === event.subject.id) as NodeData
            const targ = resolveRelative(fullSlug, node.id)
            window.spaNavigate(new URL(targ, window.location.toString()))
          }
        }),
    )
  } else {
    for (const node of nodeRenderData) {
      node.gfx.on("click", () => {
        const targ = resolveRelative(fullSlug, node.simulationData.id)
        window.spaNavigate(new URL(targ, window.location.toString()))
      })
    }
  }

  if (enableZoom) {
    const canvas = select<HTMLCanvasElement, NodeData>(app.canvas)
    const camera = zoom<HTMLCanvasElement, NodeData>()
      .extent((): [[number, number], [number, number]] => [[0, 0], [width, height]])
      .scaleExtent([0.02, 4])
      .on("start", ({ sourceEvent }) => {
        if (sourceEvent) autoFit = false
      })
      .on("zoom", ({ transform }) => {
        currentTransform = transform
        stage.scale.set(transform.k, transform.k)
        stage.position.set(transform.x, transform.y)
        // Keep sidebar labels readable even on densely connected pages.
        if (isLocalGraph) {
          const labelScale = 1 / Math.min(scale, transform.k)
          for (const node of nodeRenderData) node.label.scale.set(labelScale)
        }
        if (autoFit) return

        // zoom adjusts opacity of labels too
        const labelZoom = transform.k * opacityScale
        const scaleOpacity = Math.max((labelZoom - 1) / 3.75, 0)
        const activeNodes = nodeRenderData.filter((n) => n.active).flatMap((n) => n.label)
        for (const node of nodeRenderData) {
          if (!activeNodes.includes(node.label)) {
            node.label.alpha = showAllLocalLabels || node.simulationData.id === slug
              ? 1
              : Math.min(scaleOpacity, 1)
          }
        }
      })
    canvas.call(camera)

    // Fit the complete layout, including node radii, until the user takes
    // control. Apply through D3 so wheel and drag start at the fitted view.
    const fitView = () => {
      if (!autoFit || !graphData.nodes.length) return
      let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
      for (const node of graphData.nodes) {
        const r = nodeRadius(node) + 2
        const x = node.x ?? 0
        const y = node.y ?? 0
        left = Math.min(left, x - r)
        right = Math.max(right, x + r)
        top = Math.min(top, y - r)
        bottom = Math.max(bottom, y + r)
      }
      // Leave space for the expand button and the PSA credit in the sidebar.
      const padding = Math.min(32, width * 0.07, height * 0.07)
      const padX = isLocalGraph ? Math.min(12, padding) : padding
      const padY = isLocalGraph ? Math.min(36, height * 0.2) : padding
      const k = Math.min(
        scale,
        (width - 2 * padX) / (right - left),
        (height - 2 * padY) / (bottom - top),
      )
      const transform = zoomIdentity.translate(width / 2, height / 2).scale(k)
        .translate(-(width + left + right) / 2, -(height + top + bottom) / 2)
      canvas.call(camera.transform, transform)
    }
    fitView()
    simulation.on("tick.fit", fitView)
    resizeObserver = new ResizeObserver(() => {
      if (!graph.clientWidth || !graph.clientHeight) return
      width = graph.clientWidth
      height = graph.clientHeight
      app.renderer.resize(width, height)
      fitView()
    })
    resizeObserver.observe(graph)
  }

  // Small local graphs show their names immediately. Position labels around the
  // actual nodes instead of allowing two adjacent titles to cover each other.
  type Rect = { left: number; top: number; right: number; bottom: number }
  const intersects = (a: Rect, b: Rect) =>
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

  function placeLocalLabels() {
    // Label placement uses graph coordinates. Convert the visible canvas
    // bounds back through the same transform used to fit, zoom and pan.
    const minX = currentTransform.invertX(5)
    const maxX = currentTransform.invertX(width - 5)
    const minY = currentTransform.invertY(34)
    const maxY = currentTransform.invertY(height - 32)
    const occupied: Rect[] = nodeRenderData.map((n) => {
      const r = nodeRadius(n.simulationData) + 2
      const { x, y } = n.gfx.position
      return { left: x - r, right: x + r, top: y - r, bottom: y + r }
    })
    const ordered = nodeRenderData.filter((n) => n.label.alpha > 0).sort((a, b) => {
      const priority = (n: NodeRenderData) =>
        n.simulationData.id === hoveredNodeId ? 2 : n.simulationData.id === slug ? 1 : 0
      return priority(b) - priority(a)
    })
    for (const n of ordered) {
      const { x, y } = n.gfx.position
      if (x < minX || x > maxX || y < minY || y > maxY) continue
      const w = n.label.width
      const h = n.label.height
      const r = nodeRadius(n.simulationData) + 5
      const candidates = [
        [x - w / 2, y + r],
        [x - w / 2, y - r - h],
        [x - r - w, y - h / 2],
        [x + r, y - h / 2],
        [x - r - w, y + r],
        [x + r, y - r - h],
      ]
      const rects = candidates.map(([left, top]) => {
        left = Math.max(minX, Math.min(left, maxX - w))
        top = Math.max(minY, Math.min(top, maxY - h))
        return { left, top, right: left + w, bottom: top + h }
      })
      const best = rects.find((rect) => !occupied.some((other) => intersects(rect, other))) ?? rects[0]
      n.label.position.set(best.left + w / 2, best.top)
      occupied.push({ left: best.left - 2, top: best.top - 2, right: best.right + 2, bottom: best.bottom + 2 })
    }
  }

  let stopAnimation = false
  function animate(time: number) {
    if (stopAnimation) return
    for (const n of nodeRenderData) {
      const { x, y } = n.simulationData
      if (x === undefined || y === undefined) continue
      n.gfx.position.set(x + width / 2, y + height / 2)
      if (n.label) {
        n.label.position.set(x + width / 2, y + height / 2 + nodeRadius(n.simulationData) + 4)
      }
    }

    if (isLocalGraph) placeLocalLabels()

    for (const l of linkRenderData) {
      const linkData = l.simulationData
      l.gfx.clear()
      l.gfx.moveTo(linkData.source.x! + width / 2, linkData.source.y! + height / 2)
      l.gfx
        .lineTo(linkData.target.x! + width / 2, linkData.target.y! + height / 2)
        .stroke({ alpha: l.alpha, width: 1, color: l.color })
    }

    tweens.forEach((t) => t.update(time))
    app.renderer.render(stage)
    requestAnimationFrame(animate)
  }

  requestAnimationFrame(animate)
  return () => {
    stopAnimation = true
    resizeObserver?.disconnect()
    simulation.stop()
    app.destroy(true)
  }
}

let localGraphCleanups: (() => void)[] = []
let globalGraphCleanups: (() => void)[] = []

function cleanupLocalGraphs() {
  for (const cleanup of localGraphCleanups) {
    cleanup()
  }
  localGraphCleanups = []
}

function cleanupGlobalGraphs() {
  for (const cleanup of globalGraphCleanups) {
    cleanup()
  }
  globalGraphCleanups = []
}

document.addEventListener("nav", async (e: CustomEventMap["nav"]) => {
  const slug = e.detail.url
  addToVisited(simplifySlug(slug))

  async function renderLocalGraph() {
    cleanupLocalGraphs()
    const localGraphContainers = document.getElementsByClassName("graph-container")
    for (const container of localGraphContainers) {
      localGraphCleanups.push(await renderGraph(container as HTMLElement, slug))
    }
  }

  await renderLocalGraph()
  const handleThemeChange = () => {
    void renderLocalGraph()
  }

  document.addEventListener("themechange", handleThemeChange)
  window.addCleanup(() => {
    document.removeEventListener("themechange", handleThemeChange)
  })

  const containers = [...document.querySelectorAll<HTMLDialogElement>("dialog.global-graph-outer")]
  let generation = 0
  async function renderGlobalGraph() {
    if (containers.some((dialog) => dialog.open)) return
    const current = ++generation
    for (const dialog of containers) {
      const graph = dialog.querySelector<HTMLElement>(".global-graph-container")
      if (!graph) continue
      dialog.showModal()
      const cleanup = await renderGraph(graph, getFullSlug(window))
      if (current === generation && dialog.open) globalGraphCleanups.push(cleanup)
      else cleanup()
    }
  }

  function hideGlobalGraph() {
    generation++
    cleanupGlobalGraphs()
    for (const dialog of containers) dialog.close()
  }

  for (const dialog of containers) {
    const close = dialog.querySelector(".close-graph")
    const dismiss = (event: Event) => {
      if (event.target === dialog || event.target === close) hideGlobalGraph()
    }
    dialog.addEventListener("click", dismiss)
    dialog.addEventListener("cancel", hideGlobalGraph)
    window.addCleanup(() => {
      dialog.removeEventListener("click", dismiss)
      dialog.removeEventListener("cancel", hideGlobalGraph)
    })
  }

  function shortcutHandler(e: HTMLElementEventMap["keydown"]) {
    // Other Quartz overlays prevent the native Escape action.
    if (e.key === "Escape" && containers.some((dialog) => dialog.open)) {
      e.preventDefault()
      hideGlobalGraph()
      return
    }
    if (e.key === "g" && (e.ctrlKey || e.metaKey) && !e.shiftKey) {
      e.preventDefault()
      const anyGlobalGraphOpen = containers.some((dialog) => dialog.open)
      anyGlobalGraphOpen ? hideGlobalGraph() : renderGlobalGraph()
    }
  }

  const containerIcons = document.getElementsByClassName("global-graph-icon")
  Array.from(containerIcons).forEach((icon) => {
    icon.addEventListener("click", renderGlobalGraph)
    window.addCleanup(() => icon.removeEventListener("click", renderGlobalGraph))
  })

  document.addEventListener("keydown", shortcutHandler)
  window.addCleanup(() => {
    document.removeEventListener("keydown", shortcutHandler)
    cleanupLocalGraphs()
    hideGlobalGraph()
  })
})
