// 可选的 UIKit 实测。只在调用方指定的已启动模拟器上安装随机标识的测试宿主。
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { mioSource } from './runtime.mjs'

const device = process.argv[2]
assert(device && /^(?:booted|[A-Fa-f0-9-]{36})$/.test(device), '请指定已启动的模拟器 UDID 或 booted')
const root = fileURLToPath(new URL('../../', import.meta.url))
const native = join(root, 'uni_modules/mio-native-motion/utssdk/app-ios')
const folder = mkdtempSync(join(tmpdir(), 'mio-motion-'))
const app = join(folder, 'MotionTests.app')
const id = 'dev.mio.motion.tests.' + randomUUID().toLowerCase()
const run = (...args) => execFileSync('xcrun', args, { encoding: 'utf8', timeout: 60000 }).trim()

// 用真实的 API 生成原生执行参数，使序列化格式与 Swift 解码一起接受回归。
async function fixtures() {
    const { createMotionEngine } = await import(mioSource('shared/mio/motion/engine.ts'))
    const { createBridge } = await import(mioSource('shared/mio/motion/bridge.ts'))
    const host = () => ({ style: { setProperty() {} } })
    const write = (name, data) => writeFileSync(join(app, name + '.json'), data)
    let name = 'group'
    const backend = createBridge({
        prepareMotionNode: () => true,
        playMotion(_, data) { write(name, data); return true },
        stopMotion() {}, listenMotionDrags() {},
        bindMotionDrag(_, area, data) { write('drag', data); return true }
    })
    const m = createMotionEngine({}, backend)
    const a = host(), b = host()
    const anim = m.timeline()
        .fromTo(a, { x: 0 }, { x: 100, duration: 500, ease: 'linear' }, 0)
        .fromTo(b, { opacity: 0 }, { opacity: 1, duration: 500, ease: 'linear' }, 0)
        .play()
    assert.equal(anim.path, 'ios')
    anim.cancel()
    name = 'yoyo'
    m.fromTo(a, { x: 30 }, { x: 90, duration: 140, repeat: 1, yoyo: true }).cancel()
    name = 'loop'
    m.fromTo(a, { x: 0 }, { x: 90, duration: 240, repeat: -1 }).cancel()
    name = 'modal'
    const panel = host()
    m.timeline()
        .fromTo(panel, { opacity: 0 }, { opacity: 1, duration: 320, ease: [.33, 1, .67, 1] }, 0)
        .fromTo(panel, { scale: 1.18 }, { scale: 1, duration: 320, ease: [.33, .9, .6, 1] }, 0)
        .play().cancel()
    m.set(a, { y: 14 })
    m.bindDrag(host(), {
        axis: 'x', range: [0, 100], initial: 40, step: 10, overshoot: 12, inertia: true,
        bindings: [
            { target: a, property: 'x', output: [0, 100] }, { target: a, property: 'scale', output: [1, 2] },
            { target: a, property: 'rotate', output: [0, 180] }, { target: a, property: 'opacity', output: [0, 1] },
            { target: b, property: 'x', output: [-100, 0] }
        ],
        onChange() {}
    })
    m.dispose()
}

let installed = false
try {
    mkdirSync(app)
    await fixtures()
    writeFileSync(join(app, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>MotionTests</string>
<key>CFBundleIdentifier</key><string>${id}</string>
<key>CFBundleName</key><string>MotionTests</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>MinimumOSVersion</key><string>15.0</string>
<key>UIApplicationSceneManifest</key><dict>
<key>UISceneConfigurations</key><dict><key>UIWindowSceneSessionRoleApplication</key>
<array><dict><key>UISceneDelegateClassName</key><string>MotionScene</string></dict></array>
</dict></dict>
<key>UILaunchScreen</key><dict/>
</dict></plist>`)
    const arch = process.arch === 'arm64' ? 'arm64' : 'x86_64'
    run('--sdk', 'iphonesimulator', 'swiftc', '-parse-as-library', '-swift-version', '5', '-module-cache-path', join(folder, 'cache'),
        '-sdk', run('--sdk', 'iphonesimulator', '--show-sdk-path'), '-target', arch + '-apple-ios15.0-simulator',
        ...readdirSync(native).filter(n => n.endsWith('.swift')).map(n => join(native, n)),
        join(root, 'scripts/mio-tests/motion-ios.swift'), '-o', join(app, 'MotionTests'))
    execFileSync('codesign', ['--force', '--sign', '-', app])
    run('simctl', 'install', device, app)
    installed = true
    const output = run('simctl', 'launch', '--console', device, id)
    console.log(output)
    assert.match(output, /MIO_MOTION_OK/)
} finally {
    try {
        if (installed) run('simctl', 'uninstall', device, id)
    } finally {
        rmSync(folder, { recursive: true, force: true })
    }
}
