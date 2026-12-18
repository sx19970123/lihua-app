import { UTSHarmony } from '@dcloudio/uni-app-x-vapor-runtime'
import { systemDateTime } from '@kit.BasicServicesKit'
import harmonyWindow from '@ohos.window'
import displaySync from '@ohos.graphics.displaySync'

// DisplaySync.timestamp 是单调时钟的纳秒值。触摸事件的 timeStamp 只用于触摸间隔。
export function now(): number {
  return systemDateTime.getUptime(systemDateTime.TimeType.ACTIVE, true) / 1000000
}

export function stage(): harmonyWindow.WindowStage {
  return UTSHarmony.getWindowStage() as harmonyWindow.WindowStage
}

export class Clock {
  readonly preference?: boolean
  readonly frame: (stamp: number) => void
  active: boolean = false

  constructor(preference: boolean | undefined, frame: (stamp: number) => void) {
    this.preference = preference
    this.frame = frame
  }

  start(): void {
    if (this.active) return
    this.active = true
    clocks.add(this)
    try { refresh() }
    catch (error) {
      this.stop()
      throw new Error("DisplaySync 启动失败")
    }
  }

  stop(): void {
    if (!this.active) return
    this.active = false
    clocks.delete(this)
    refresh()
  }
}

const clocks: Set<Clock> = new Set<Clock>()
let windowStage: harmonyWindow.WindowStage | null = null
let sync: displaySync.DisplaySync | null = null
let hidden = false
let preferHigh = false
let requested = false

export function setHigh(enabled: boolean): void {
  preferHigh = enabled
  refresh()
}

function visibility(type: harmonyWindow.WindowStageEventType): void {
  if (type === harmonyWindow.WindowStageEventType.HIDDEN || type === harmonyWindow.WindowStageEventType.PAUSED) hidden = true
  else if (type === harmonyWindow.WindowStageEventType.SHOWN || type === harmonyWindow.WindowStageEventType.ACTIVE ||
    type === harmonyWindow.WindowStageEventType.RESUMED) hidden = false
  else return
  refresh()
}

function unplug(): void {
  const old = sync
  sync = null
  if (old === null) return
  try { old.stop() } catch (_) {}
  try { old.off('frame') } catch (_) {}
}

// 同一轮只注册一个系统回调。最后一个任务结束后释放帧率请求和窗口监听。
function refresh(): void {
  if (clocks.size === 0) {
    unplug()
    if (windowStage) {
      try { windowStage.off('windowStageEvent', visibility) } catch (_) {}
      windowStage = null
    }
    hidden = false
    return
  }
  if (!windowStage) {
    const current = stage()
    current.on('windowStageEvent', visibility)
    windowStage = current
  }
  if (hidden) { unplug(); return }
  let high = false
  clocks.forEach((task: Clock) => { if (task.preference ?? preferHigh) high = true })
  if (sync !== null && requested === high) return
  const source = displaySync.create()
  if (high) {
    // 只申请期望范围，不覆盖系统设置。设备可能限制在当前刷新率。
    try { source.setExpectedFrameRateRange({ min: 60, max: 120, expected: 120 }) } catch (_) {}
  }
  source.on('frame', (data: displaySync.IntervalInfo) => {
    if (source !== sync) return
    const stamp = data.timestamp / 1000000
    const batch = Array.from(clocks)
    for (const task of batch) {
      if (task.active) task.frame(stamp)
    }
  })
  try { source.start() }
  catch (error) {
    source.off('frame')
    if (sync === null) throw new Error("DisplaySync 启动失败")
    return
  }
  unplug()
  requested = high
  sync = source
}
