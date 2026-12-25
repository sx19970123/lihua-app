import { registerHooks } from 'node:module'

// 按压共用 Android 反馈模块，但进度条没有波纹目标。意外调用原生波纹时让测试失败。
export function guardProgressRipple(t) {
    const code = `
        function forbidden() { throw Error('进度条不应主动创建原生波纹') }
        export { forbidden as pressDrawableRipple, forbidden as releaseDrawableRipple,
            forbidden as expandRipple, forbidden as fadeRipple }
    `
    const hooks = registerHooks({
        resolve(id, context, next) {
            return id === '@/uni_modules/mio-native-ripple'
                ? { url: 'data:text/javascript,' + encodeURIComponent(code), shortCircuit: true }
                : next(id, context)
        }
    })
    t.after(() => hooks.deregister())
}
