import { UniElement } from '@dcloudio/uni-app-x-vapor-runtime'
import { ensure } from './MotionTrack'

export type Notify = (id: string, data: string) => void
export type DragInput = (id: string, phase: string, position: number, velocity: number) => void
export let notify: Notify | null = null
export let dragInput: DragInput | null = null
export function listenScenes(cb: Notify): void { notify = cb }
export function listenDrags(cb: DragInput): void { dragInput = cb }

export function parse<T>(text: string): T {
  ensure(text.length <= 1024 * 1024)
  return JSON.parse(text) as T
}

export abstract class Session {
  readonly id: string
  constructor(id: string) { this.id = id }
  alive(): boolean { return sessions.get(this.id) === this }
  abstract start(): void
  abstract dispose(): void
  positionAtStop(): number | null { return null }
}

export abstract class Drawing extends Session {
  readonly host: UniElement
  constructor(id: string, host: UniElement) {
    super(id)
    this.host = host
  }
  abstract write(value: number, blur: number): void
}

// 暂存期只跨同一轮同步调用。先完成解析和校验，再统一登记订阅。
const pending: Map<string, UniElement[]> = new Map<string, UniElement[]>()
const sessions: Map<string, Session> = new Map<string, Session>()

export function prepare(id: string, node: UniElement): boolean {
  if (!node || node.isConnected === false || sessions.has(id)) return false
  let nodes = pending.get(id)
  if (!nodes) {
    nodes = []
    pending.set(id, nodes)
  }
  if (nodes.length >= 256) return false
  nodes.push(node)
  return true
}

export function find(id: string): Session | undefined { return sessions.get(id) }

export function stop(id: string): number | null {
  pending.delete(id)
  const session = sessions.get(id)
  if (!session) return null
  sessions.delete(id)
  session.dispose()
  return session.positionAtStop()
}

export function attach(id: string, create: (nodes: UniElement[]) => Session): boolean {
  if (sessions.has(id)) return false
  const nodes = pending.get(id) ?? []
  pending.delete(id)
  try {
    const session = create(nodes)
    sessions.set(id, session)
    session.start()
    return true
  } catch (_) {
    stop(id)
    return false
  }
}
