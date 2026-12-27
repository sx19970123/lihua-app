import { getCurrentPages, getUniApp, UniPageImpl, UTSHarmony } from '@dcloudio/uni-app-x-vapor-runtime'
import { ComponentContent, UIContext } from '@kit.ArkUI'

// OverlayManager 位于页面导航栏和 tabBar 之上。每段单独命中，中间不铺全屏容器。
class Region {
  y: number
  height: number
  alpha: number
  tap: () => void

  constructor(y: number, height: number, alpha: number, tap: () => void) {
    this.y = y
    this.height = height
    this.alpha = alpha
    this.tap = tap
  }
}

@Builder
function buildRegion(data: Region) {
  Row()
    .width('100%')
    .height(data.height)
    .position({ x: 0, y: data.y })
    .backgroundColor('rgba(0,0,0,' + data.alpha + ')')
    .hitTestBehavior(HitTestMode.Block)
    .onClick(() => data.tap())
}

class Strip {
  readonly ui: UIContext
  readonly bottom: boolean
  readonly content: ComponentContent<Region>
  private data: Region

  constructor(ui: UIContext, y: number, height: number, alpha: number, bottom: boolean) {
    this.ui = ui
    this.bottom = bottom
    this.data = new Region(y, height, alpha, () => {
      if (strips.includes(this)) onTap?.(bottom)
    })
    this.content = new ComponentContent(ui, wrapBuilder(buildRegion), this.data)
  }

  // 只更新背景，透明遮罩也必须拦截点击。
  paint(alpha: number): void {
    const data = this.data
    if (alpha === data.alpha) return
    this.data = new Region(data.y, data.height, alpha, data.tap)
    this.content.update(this.data)
  }
}

let onTap: ((bottom: boolean) => void) | null = null
const strips: Strip[] = []

export function listen(tap: (bottom: boolean) => void): void {
  onTap = tap
}

function owner(id: string | null): UniPageImpl | null {
  const pages = getCurrentPages() as UniPageImpl[]
  const page = pages[pages.length - 1]
  if (!page) return null
  const dialogs = page.getDialogPages()
  const front = dialogs.length > 0 ? dialogs[dialogs.length - 1] as UniPageImpl : page
  return id === null || front.__nativePageId === id ? front : null
}

// Vapor 的玻璃栏不缩短 pageBody。量取整个浮动容器，包含安全区和拉伸留白。
// 0 表示无需让位，-1 表示页面或悬浮栏还未布局，由组件按已有节奏重试。
export function floatingInset(id: string | null): number {
  try {
    const page = owner(id)
    if (!page) return -1
    // 按前台页 ID 查找鸿蒙原生页，弹窗打开时只量取弹窗所属的底栏。
    const nativePage = getUniApp()?.pageManager.findPageById(page.__nativePageId)
    if (!nativePage) return -1
    const bar = nativePage.parentPage?.page?.tabBarController
    if (!bar?.isVisible || !bar.style.glassEffect) return 0
    if (!bar.tabBar) return -1
    const ui = UTSHarmony.getCurrentWindow().getUIContext()
    const node = ui.getFrameNodeByUniqueId(bar.tabBar.getUniqueId())
    const height = node?.getMeasuredSize().height ?? 0
    return height > 0 ? ui.px2vp(height) : -1
  } catch (_) {
    return -1
  }
}

export function hide(): void {
  // 先使已排队的点击失效。窗口销毁时某个节点清理失败也要继续释放其余节点。
  for (const strip of strips.splice(0)) {
    try { strip.ui.getOverlayManager().removeComponentContent(strip.content) } catch (_) {}
    try { strip.content.dispose() } catch (_) {}
  }
}

function add(ui: UIContext, y: number, height: number, alpha: number, bottom: boolean): void {
  if (height <= 0 || y < 0) return
  const strip = new Strip(ui, y, height, alpha, bottom)
  strips.push(strip)
  ui.getOverlayManager().addComponentContent(strip.content)
}

export function show(pageId: string | null, top: number, rects: number[], topAlpha: number, barAlpha: number): boolean {
  hide()
  try {
    if (!owner(pageId)) return false
    const win = UTSHarmony.getCurrentWindow()
    const ui = win.getUIContext()
    const height = ui.px2vp(win.getWindowProperties().windowRect.height)
    if (!(height > 0) || top > height) return false
    add(ui, 0, top, topAlpha, false)
    for (let i = 0; i + 1 < rects.length; i += 2) {
      // 占位栏的终点可能是屏幕底，分屏时只盖到实际窗口底。pageBody.bottom 会向上取整。
      const end = rects[i + 1] === Math.ceil(height) ? rects[i + 1] : Math.min(height, rects[i + 1])
      const size = end - rects[i]
      if (rects[i] >= 0) add(ui, height - size, size, barAlpha, true)
    }
    return true
  } catch (_) {
    hide()
    return false
  }
}

export function update(top: number, bar: number): void {
  for (const strip of strips) strip.paint(strip.bottom ? bar : top)
}
