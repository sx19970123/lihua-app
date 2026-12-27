import { UniElement, TouchEvent as UniTouchEvent } from '@dcloudio/uni-app-x-vapor-runtime'
import display from '@ohos.display'
import { Clock, now } from './MotionClock'
import { Session } from './MotionSession'

export enum Claim { Pending, Accept, Yield }
export interface Cadence {
  maximum: number
  updates: number
  touches: number
}

// ArkTS 直接接收首个触点。确定方向后才拦截滚动，轻点、让位及取消都保留原来的组件语义。
export abstract class Contact extends Session {
  protected area: UniElement
  private finger: number | null = null
  private remove: (() => void)[] = []
  protected displayClock: Clock
  protected measure: boolean = false
  private lastMovement: number = 0
  private firstTouch: number = 0
  private lastTouch: number = 0
  private touches: number = 0
  private updates: number = 0
  private firstFrame: number = 0
  private lastFrame: number = 0

  constructor(id: string, area: UniElement, preference?: boolean) {
    super(id)
    this.area = area
    this.displayClock = new Clock(preference, (stamp: number) => {
      if (this.measure) {
        if (this.updates++ === 0) this.firstFrame = stamp
        this.lastFrame = stamp
      }
      if (now() - this.lastMovement > 100) this.displayClock.stop()
    })
  }

  protected abstract down(x: number, y: number, time: number): Claim
  protected abstract move(x: number, y: number, time: number, up: boolean): Claim
  protected abstract end(time: number, cancelled: boolean): void

  private listen(name: string, fn: (event: UniTouchEvent) => void): void {
    const handle = this.area.addEventListener<UniTouchEvent, void>(name, fn)
    this.remove.push(() => this.area.removeEventListener(name, handle))
  }

  protected bind(): void {
    this.listen('touchstart', (event: UniTouchEvent) => {
      if (this.finger !== null || event.touches.length !== 1 || !this.alive()) return
      const p = event.touches[0]
      this.touches = this.updates = 0
      this.finger = p.identifier
      this.claim(this.down(p.clientX, p.clientY, event.timeStamp), event)
    })
    this.listen('touchmove', (event: UniTouchEvent) => this.handle(event, false, false))
    this.listen('touchend', (event: UniTouchEvent) => this.handle(event, true, false))
    this.listen('touchcancel', (event: UniTouchEvent) => this.handle(event, true, true))
  }

  private handle(event: UniTouchEvent, up: boolean, cancelled: boolean): void {
    if (this.finger === null || !this.alive()) return
    const list = up ? event.changedTouches : event.touches
    const p = list.find(t => t.identifier === this.finger)
    if (!p && (!up || list.length > 0 || event.touches.some(t => t.identifier === this.finger))) return
    if (p && !cancelled) this.claim(this.move(p.clientX, p.clientY, event.timeStamp, up), event)
    if (up && this.finger !== null && this.alive()) {
      this.reset()
      this.end(event.timeStamp, cancelled)
    }
  }

  private claim(phase: Claim, event: UniTouchEvent): void {
    if (this.finger === null || !this.alive()) return
    if (phase === Claim.Yield) this.reset()
    if (phase !== Claim.Accept || event.type !== 'touchmove') return
    event.preventDefault()
    // 只有滑块统计与显式高刷需要额外的显示回调，位置仍在触摸事件内直写。
    if (!this.measure && !this.displayClock.high) {
      this.displayClock.stop()
      return
    }
    if (this.measure) {
      if (this.touches++ === 0) this.firstTouch = event.timeStamp
      this.lastTouch = event.timeStamp
    }
    this.lastMovement = now()
    try { this.displayClock.start() } catch (_) { /* 触摸仍可直写 */ }
  }

  protected cadence(): Cadence | undefined {
    if (this.touches < 2 || this.updates < 2 || this.lastTouch <= this.firstTouch || this.lastFrame <= this.firstFrame) return undefined
    return {
      maximum: display.getDefaultDisplaySync().refreshRate,
      updates: Math.round(1000 * (this.updates - 1) / (this.lastFrame - this.firstFrame)),
      touches: Math.round(1000 * (this.touches - 1) / (this.lastTouch - this.firstTouch))
    }
  }

  protected reset(): void {
    this.finger = null
    this.displayClock.stop()
  }

  dispose(): void {
    this.reset()
    for (const off of this.remove) {
      try { off() } catch (_) {}
    }
    this.remove.length = 0
  }
}
