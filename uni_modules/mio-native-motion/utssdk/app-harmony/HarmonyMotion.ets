import { Morph } from './MotionMorph'
import { UniElement } from '@dcloudio/uni-app-x-vapor-runtime'
import { attach, find } from './MotionSession'
import { Drag } from './MotionDrag'
import { Follow } from './MotionFollow'
import { Pan } from './MotionPan'
import { Playback } from './MotionPlayback'
import { Gradient } from './MotionGradient'
import { Scene } from './MotionScene'

export function play(id: string, data: string, done: (reason: string) => void): boolean {
  return attach(id, (nodes: UniElement[]) => new Playback(id, nodes, data, done))
}

export function drag(id: string, area: UniElement, data: string): boolean {
  return attach(id, (nodes: UniElement[]) => new Drag(id, area, nodes, data))
}

export function setDrag(id: string, value: number): void {
  const item = find(id)
  if (item instanceof Drag) item.set(value)
}

export function follow(id: string, area: UniElement, data: string): boolean {
  return attach(id, (nodes: UniElement[]) => new Follow(id, area, nodes, data))
}

export function sync(id: string, data: string): boolean {
  const item = find(id)
  try { return item instanceof Follow && item.sync(data) }
  catch (_) { return false }
}

export function pan(id: string, area: UniElement, data: string): boolean {
  return attach(id, (nodes: UniElement[]) => new Pan(id, area, nodes, data))
}

export function scene(id: string, data: string): boolean {
  return attach(id, (nodes: UniElement[]) => new Scene(id, nodes, data))
}

export function update(id: string, data: string): boolean {
  const item = find(id)
  try { return item instanceof Scene && item.update(data) }
  catch (_) { return false }
}

export function read(id: string, presentation: boolean): string {
  const item = find(id)
  if (item instanceof Scene) return item.report(presentation)
  if (item instanceof Pan) return item.report('read')
  return ''
}

export function gradient(id: string, node: UniElement, data: string): boolean {
  return attach(id, (nodes: UniElement[]) => new Gradient(id, node, data, nodes[0]))
}

export function setGradient(id: string, value: number): boolean {
  const item = find(id)
  if (!(item instanceof Gradient)) return false
  try {
    item.write(value, -1)
    return true
  } catch (_) { return false }
}

export function morph(id: string, node: UniElement, data: string): boolean {
  return attach(id, () => new Morph(id, node, data))
}

export function setMorph(id: string, value: number, blur: number): boolean {
  const item = find(id)
  if (!(item instanceof Morph)) return false
  try {
    item.write(value, blur)
    return true
  } catch (_) { return false }
}

export function retarget(id: string, text: string): boolean {
  const item = find(id)
  if (!(item instanceof Morph)) return false
  try {
    item.retarget(text)
    return true
  } catch (_) { return false }
}
