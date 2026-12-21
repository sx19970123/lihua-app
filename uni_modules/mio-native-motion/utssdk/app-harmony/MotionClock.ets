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
  preference?: boolean
  readonly frame: (stamp: number) => void
  active: boolean = false
  private timer: number | null = null
  private failed?: () => void

  constructor(preference: boolean | undefined, frame: (stamp: number) => void, failed?: () => void) {
    this.preference = preference
    this.frame = frame
    this.failed = failed
  }

  get waiting(): boolean { return this.timer !== null }
  get high(): boolean { return this.preference ?? preferHigh }

  // 等待期间保留窗口监听，避免在后台重新启动 DisplaySync。
  start(delay: number = 0): void {
    if (this.active && !this.waiting && delay < 16) return
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    if (delay >= 16) {
      const timer = setTimeout(() => {
        if (!this.active || this.timer !== timer) return
        this.timer = null
        reconnect()
      }, Math.min(2147483647, Math.ceil(delay)))
      this.timer = timer
    }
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
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    this.active = false
    clocks.delete(this)
    refresh()
  }

  abort(): void {
    this.active = false
    clocks.delete(this)
    batch = null
    this.failed?.()
  }
}

const clocks: Set<Clock> = new Set<Clock>()
let batch: Clock[] | null = null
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
  reconnect()
}

// 异步恢复失败时已经没有同步提交方，通知受影响的执行层接回本轮。
function reconnect(): void {
  try { refresh() }
  catch (_) {
    const batch = Array.from(clocks)
    for (const task of batch) if (task.active && !task.waiting) task.abort()
    if (clocks.size === 0) refresh()
  }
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
  batch = null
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
  let ready = false
  clocks.forEach((task: Clock) => {
    if (task.waiting) return
    ready = true
    if (task.high) high = true
  })
  if (!ready) { unplug(); return }
  if (sync !== null && requested === high) return
  const source = displaySync.create()
  if (high) {
    // 只申请期望范围，不覆盖系统设置。设备可能限制在当前刷新率。
    try { source.setExpectedFrameRateRange({ min: 60, max: 120, expected: 120 }) } catch (_) {}
  }
  source.on('frame', (data: displaySync.IntervalInfo) => {
    if (source !== sync) return
    const stamp = data.timestamp / 1000000
    // 订阅和等待状态未变时复用快照。故障任务先退订，同一帧继续推进其余任务。
    if (!batch) batch = Array.from(clocks).filter((task: Clock) => !task.waiting)
    const current = batch
    let failure: Error | null = null
    for (const task of current) {
      if (!task.active || task.waiting) continue
      try { task.frame(stamp) }
      catch (error) {
        task.stop()
        if (!failure) failure = error as Error
      }
    }
    if (failure) throw failure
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
