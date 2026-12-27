// npm run ripple:test:android -- <adb serial>。可用 MIO_RIPPLE_SCREENSHOT 指定按住时的 PNG。
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { extension, root, runAndroidTest } from './android-device.mjs'
import { lightPalette, darkPalette, resolveRippleColor, rippleArgb } from '../../utils/mio/components/color.ts'

const hx = process.env.HX_APP_ROOT || extension(/^dcloud\.hbuilderx-uniapp-sdk-/, 'sdk.app/Contents/HBuilderX')
if (!hx) throw Error('请设置 HX_APP_ROOT 指向含 plugins/uniapp-uts-v1 的 HBuilderX 目录')

// 交给 HBuilder 自带的 Node 与 UTS 编译器，避免在测试里另写一套原生涟漪。
function compileDrawable(dir) {
    const plugin = join(hx, 'plugins/uniapp-uts-v1')
    const source = join(root, 'uni_modules/mio-native-ripple/utssdk/app-android')
    const options = {
        mode: 'build', vapor: true, hbxVersion: JSON.parse(readFileSync(join(plugin, 'package.json'), 'utf8')).version,
        input: { root: source, filename: join(source, 'drawable.uts'), paths: {} },
        output: { outDir: dir, package: 'uts.sdk.modules.mioNativeRipple', extname: 'kt',
            isX: true, isApp: true, isDom2: true, isJsDriven: true, isModule: true }
    }
    const compile = `require(process.argv[1]).toKotlin(JSON.parse(process.argv[2])).then(result => {
        if (result.error) throw result.error
    })`
    execFileSync(join(hx, 'plugins/node/node'), ['-e', compile,
        join(plugin, 'node_modules/@dcloudio/uts'), JSON.stringify(options)], { stdio: 'inherit' })
    return [join(dir, 'drawable.kt')]
}

// 首行保留 Android 原生底色，末行用与默认高亮同色的极端底色检验反向选色。
const samples = [lightPalette, darkPalette].flatMap((palette, i) => {
    const dark = i === 1
    return [null, palette.emphasisBg, palette.secondaryBg, palette.primarySolid, palette.success,
        palette.warning, palette.dangerSolid, palette.emphasisColor].map(background => ({
        dark, background, argb: rippleArgb(resolveRippleColor(dark, background ?? undefined))
    }))
})
await runAndroidTest({
    suite: 'ripple', activity: 'uts.sdk.modules.mioNativeRipple.RippleTests', minSdk: 26,
    prepare: compileDrawable, assets: { samples }, screenshot: process.env.MIO_RIPPLE_SCREENSHOT
})
