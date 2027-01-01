import { readFileSync } from 'node:fs'
import { registerHooks, stripTypeScriptTypes } from 'node:module'

// 直接执行插件源码。只替换 SDK 的窗口、时钟和设备信息，绘制输出另用真机验证。
const root = new URL('../../uni_modules/mio-native-motion/utssdk/app-harmony/', import.meta.url).href
const mock = 'data:text/javascript;base64,' + Buffer.from(`
    export const runtime = { now: 1000, displays: new Set(), visibility: null, fail: false }
    const stage = {
        getMainWindowSync() { return { getUIContext() {} } },
        on(event, callback) { runtime.visibility = callback },
        off(event, callback) { if (runtime.visibility === callback) runtime.visibility = null }
    }
    export const UTSHarmony = { getWindowStage: () => stage }
    export const systemDateTime = { TimeType: { ACTIVE: 0 }, getUptime: () => runtime.now * 1e6 }
    export class RenderNode {
        invalidate() { this.dirty = true }
    }
    export class FrameNode {
        commonAttribute = {
            width: value => { this.width = value; return this.commonAttribute },
            height: value => { this.height = value; return this.commonAttribute }
        }
        commonEvent = { setOnSizeChange: fn => { this.resize = fn } }
        getRenderNode() { return { appendChild: child => { this.layer = child } } }
    }
    export const UniElement = null, UniNativeViewElement = null, UniTouchEvent = null
    export const DrawContext = null, image = null
    export const drawing = {
        TileMode: { CLAMP: 0 }, ShaderEffect: { createLinearGradient: (...args) => args },
        BlendMode: { DST_IN: 1 },
        Brush: class {
            setAntiAlias() {}
            setBlendMode(value) { this.blend = value }
            setShaderEffect(value) { this.shader = value }
        }
    }
    export default {
        WindowStageEventType: { HIDDEN: 1, PAUSED: 2, SHOWN: 3, ACTIVE: 4, RESUMED: 5 },
        getDefaultDisplaySync: () => ({ refreshRate: 90, densityPixels: 3 }),
        create() {
            return {
                on(name, cb) { this.frame = cb },
                off() { this.frame = null },
                setExpectedFrameRateRange(range) { this.high = range.expected },
                start() {
                    if (runtime.fail) throw Error('DisplaySync')
                    runtime.displays.add(this)
                },
                stop() { runtime.displays.delete(this) }
            }
        }
    }
`).toString('base64')

export async function harmonyRuntime() {
    const hooks = registerHooks({
        resolve(id, context, next) {
            if (context.parentURL?.startsWith(root)) {
                if (id.startsWith('./')) return { shortCircuit: true, url: new URL(id + '.ets', root).href }
                if (/^@(dcloudio\/|ohos\.|kit\.)/.test(id)) return { shortCircuit: true, url: mock }
            }
            return next(id, context)
        },
        load(url, context, next) {
            if (!url.startsWith(root) || !url.endsWith('.ets')) return next(url, context)
            const raw = readFileSync(new URL(url), 'utf8')
            // ArkTS 的普通 import 允许混用接口和运行时值。Node 仅擦除类型声明。
            const names = [...raw.matchAll(/^export (?:type|interface) (\w+)/gm)].map(m => m[1])
            const source = stripTypeScriptTypes(raw, { mode: 'transform' }) +
                names.map(name => '\nexport const ' + name + ' = undefined').join('')
            return { shortCircuit: true, format: 'module', source }
        }
    })
    try {
        const modules = await Promise.all(['HarmonyMotion', 'MotionTrack', 'MotionPlan', 'MotionSession',
            'MotionClock', 'MotionGradient', 'MotionField'].map(name => import(root + name + '.ets')))
        return Object.assign({}, ...modules, await import(mock))
    } finally { hooks.deregister() }
}
