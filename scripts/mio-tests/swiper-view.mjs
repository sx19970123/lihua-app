import { setImmediate as flush } from 'node:timers/promises'
import { watch, shallowRef } from 'vue'
import { view } from './motion-view.mjs'
import { mioSource } from './runtime.mjs'

const { useSwiperLayout: layout } = await import(mioSource('components/mio-swiper/core/layout.ts'))

function wire(node) {
    const key = name => 'on' + name[0].toUpperCase() + name.slice(1)
    node.addEventListener = (name, fn) => { node[key(name)] = fn; return fn }
    node.removeEventListener = (name, fn) => { if (node[key(name)] === fn) delete node[key(name)] }
}

// 真实的页、插槽与 Motion 引擎。仅提供宿主的布局和页面可见性钩子。
export async function swiperView(createMotion, options = {}) {
    const indicator = await view('mio-swiper/parts/swiper-indicator', {
        shallowRef(...args) {
            const element = shallowRef(...args)
            watch(element, node => {
                if (node) wire(node)
            }, { flush: 'sync' })
            return element
        }
    })
    const page = await view('mio-swiper/parts/swiper-page')
    return view('mio-swiper/mio-swiper', {
        createMotion, onPageHide() {}, onPageShow() {}, onResize() {},
        useSwiperLayout(props, hidden) {
            const state = layout(props, hidden)
            watch(state.track, node => {
                if (!node) return
                node.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 160 })
                node.getBoundingClientRectAsync = async () => node.getBoundingClientRect()
                wire(node)
            }, { flush: 'sync' })
            return state
        },
        ...options
    }, { 'swiper-page': page, 'swiper-indicator': indicator })
}

export async function measureTrack(node, width = 300, height = 160) {
    node.getBoundingClientRectAsync = async () => ({ left: 0, top: 0, width, height })
    await flush()
}

export function finger(clientX, clientY = 20, identifier = 0, ended = false) {
    const point = { clientX, clientY, identifier }
    return { changedTouches: [point], touches: ended ? [] : [point], preventDefault() { this.prevented = true } }
}

export function swipe(track, delta, cross = 0, cancel = false) {
    if (!track.onTouchstart) return
    track.onTouchstart(finger(180))
    const moved = finger(180 + delta, 20 + cross)
    track.onTouchmove(moved)
    track[cancel ? 'onTouchcancel' : 'onTouchend'](finger(180 + delta, 20 + cross, 0, true))
    return moved.prevented
}
