// 可选的 UIKit 实测。只在调用方指定的已启动模拟器上安装随机标识的测试宿主。
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { bindDeck } from '../../laboratory/motion/swipe-deck.ts'
import { bindPipe } from '../../laboratory/motion/pipe-motion.ts'
import { mioSource } from './runtime.mjs'
import { scrollFixture } from './motion-fixtures.mjs'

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
    const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
    const { bindValuePipe } = await import(mioSource('shared/mio/track/pipe.ts'))
    const { createBridge } = await import(mioSource('shared/mio/motion/platform/native/bridge.ts'))
    const { appendTransition } = await import(mioSource('components/mio-motion-transition/presets.ts'))
    const host = () => ({ style: { setProperty() {} } })
    const write = (name, data) => writeFileSync(join(app, name + '.json'), data)
    write('scroll', JSON.stringify(scrollFixture.plan))
    write('scrollFollow', JSON.stringify(scrollFixture.follow))
    scrollFixture.commands.forEach((command, i) => write('scroll' + i, JSON.stringify(command)))
    let name = 'group'
    let panName = 'deck', sceneName = 'scene'
    let submitted
    const backend = createBridge({
        attachMotionMorph(id, target, data) {
            write(target.name, data)
            write(target.name + 'Id', id)
            return true
        },
        setMotionMorph() { return true }, retargetMotionMorph() { return true }, detachMotionMorph() {},
        attachMotionGradient(id, target, data) {
            write(target.name, data)
            write(target.name + 'Id', id)
            return true
        },
        setMotionGradient() { return true }, detachMotionGradient() {},
        listenMotionScenes() {},
        attachMotionFollow(_, area, data) { write(area.name ?? 'follow', data); return true },
        syncMotionFollow(_, data) { write('sync', data); return true },
        attachMotionPan(_, area, data) { write(panName, data); return true },
        attachMotionScene(_, data) {
            write(sceneName, data)
            submitted = { revision: 0, positions: [0], events: [false] }
            return true
        },
        readMotionScene() { return JSON.stringify(submitted) },
        updateMotionScene(_, data) {
            const { revision, tracks } = JSON.parse(data)
            write('command' + revision, data)
            submitted = { revision, positions: tracks.map(t => t.position), events: [tracks[0].value >= .5] }
            return true
        },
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
    name = 'spin'
    const spin = m.fromTo(host(), { rotate: 0 }, { rotate: 360, duration: 5000, repeat: -1, ease: 'linear' })
    assert.equal(spin.path, 'ios')
    spin.cancel()
    name = 'modal'
    const panel = host()
    const line = m.timeline()
    appendTransition(line, panel, 'modal', true, true)
    line.play().cancel()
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
    const progress = m.value(0)
    const scene = m.scene(s => {
        s.bind(host(), { y: progress.map([0, 1], [24, 0]), scale: progress.map([0, 1], [.9, 1]) })
        s.bind(host(), { opacity: progress.mul(.5) })
        s.on(progress.gte(.5), 'enter', () => {})
    }, { measureFrameIntervals: true })
    assert.equal(scene.path, 'ios')
    const job = progress.to(1, { duration: 400, ease: 'linear' })
    assert.equal(job.path, 'ios')
    job.pause()
    job.seek(200)
    job.resume()
    assert.equal(submitted.revision, 4)
    const deck = bindDeck(m, { area: host(), front: host(), back: host(), left: host(), right: host(), down: host() },
        52, 380, assert.fail, assert.fail)
    assert.equal(deck.path, 'ios')
    const follow = { revision: 0, axis: 'x', length: 300, position: 180, step: 3, slop: 5, inset: 44, stretch: 0 }
    const pilot = backend.attachFollow(host(), host(), host(), follow, assert.fail)
    assert.equal(pilot.path, 'ios')
    assert.equal(pilot.sync({ ...follow, revision: 1, position: 48 }), true)
    pilot.dispose()
    const toggle = backend.attachFollow({ ...host(), name: 'toggle' }, host(), host(), {
        ...follow, length: 22, travel: 18, position: 0, step: 22 / 3, inset: 41, fade: true, preferHighFrameRate: true
    }, assert.fail)
    assert.equal(toggle.path, 'ios')
    toggle.dispose()
    const ink = { ...host(), name: 'glyph' }
    const gradient = m.gradient(ink, { clip: 'text', colors: ['#336', '#fff', '#336'], width: .5, position: -.25 },
        { position: 1.25 })
    const mask = m.mask({ ...host(), name: 'mask' }, { colors: ['#0000', '#000f', '#0000'], width: .5, position: -.25 },
        { position: 1.25 })
    name = 'sweep'
    const sweep = m.timeline().to([gradient, mask], { value: 1, duration: 600, ease: 'linear' })
        .to(ink, { x: 120, duration: 600, ease: 'linear' }, 0).play()
    assert.equal(sweep.path, 'ios')
    sweep.cancel()
    m.gradient({ ...host(), name: 'diagonal' }, { colors: ['#00f', '#f00', '#00f'], angle: 135 })
    m.gradient({ ...host(), name: 'fill' }, { colors: ['#0000', '#123', '#fff'], stops: [0, .2, 1], angle: 60 },
        { colors: ['#ffff', '#abc', '#fff'], stops: [0, .8, 1], angle: 120, width: .5 })
    const options = { from: '123', to: '456', width: 128, height: 64, fontSize: 34, pixelRatio: 2 }
    const digits = { ...host(), name: 'digits' }
    const morph = m.morphText(digits, { ...options, fill: { colors: ['#f00', '#00f'], to: { angle: 130 } } })
    assert.equal(morph.path, 'ios', morph.reason)
    name = 'morph'
    const change = m.timeline().to(morph, { value: 1, duration: 480, ease: 'linear' }, 0)
        .to(morph, { blur: 4, duration: 180 }, 0).to(morph, { blur: 0, duration: 180 }, 300)
        .to(digits, { x: 40, duration: 480 }, 0).play()
    assert.equal(change.path, 'ios', change.reason)
    change.cancel()
    name = 'morphYoyo'
    m.fromTo(morph, { value: 0 }, { value: 1, duration: 100, repeat: 1, yoyo: true }).cancel()
    sceneName = 'morphScene'
    const amount = m.value(.25)
    const linked = m.scene(s => {
        s.bind(digits, { x: amount.mul(80) })
        s.bind(morph, { value: amount, blur: amount.mul(8) })
    })
    assert.equal(linked.path, 'ios', linked.reason)
    linked.dispose()
    sceneName = 'pipe'
    const ms = m.value(0)
    const pipeNodes = {
        thumb: host(), fill: host(), ports: Array.from({ length: 4 }, host), cells: Array.from({ length: 16 }, host)
    }
    const geometry = {
        length: 300, shape: { start: 20, end: 20, long: 36 }, label: { font: 13, pitch: 9.36, span: 39 },
        gap: 8, speed: 1.25, snapAt: .6, snapMs: 80, fade: .08
    }
    const pipe = m.scene(s => {
        bindValuePipe(s, pipeNodes, bindPipe(s, ms, pipeNodes, geometry, () => {}))
    }, { frameRate: 'maximum' })
    assert.equal(pipe.path, 'ios')
    pipe.dispose()
    // 用正式 Slider 声明联动。模拟 Swift 首次跨过左侧阈值，记录实际生成的吸附命令。
    const { linkSliderPipe } = await import(mioSource('components/mio-slider/core/pipe.ts'))
    const { createValueLayout } = await import(mioSource('components/mio-slider/core/layout.ts'))
    let cross, frame
    const runtime = createMotionEngine({}, {
        path: 'ios',
        attachScene(targets, plan, receive) {
            assert.equal(targets.length, 20)
            assert.equal(plan.version, 2)
            assert.equal(plan.inputs[plan.follow.index], 180)
            write('livePipe', JSON.stringify(plan))
            cross = receive
            frame = { revision: 0, followPosition: 180, positions: plan.inputs.map(() => 0), events: [false, false, false, false] }
            return { read: () => frame, dispose() {}, update(revision, tracks) {
                const moving = tracks.filter(track => track.direction)
                assert.equal(moving.length, 1)
                const [snap] = moving
                assert.deepEqual([snap.value, snap.spans[0].from, snap.spans[0].to, snap.duration], [.6, .6, 1, 80])
                write('liveSnap', JSON.stringify({ revision, tracks }))
                frame.revision = revision
                return true
            } }
        }
    })
    const live = linkSliderPipe(runtime, {
        ports: Array.from({ length: 4 }, host), cells: Array.from({ length: 16 }, host)
    }, {
        driver: { path: 'ios', id: 'source' }, label: createValueLayout('60%', false, 24, 3, 300)(100),
        vertical: false, length: 300, inset: 2, position: 180, side: 'start'
    }, assert.fail)
    frame.followPosition = 26.5
    frame.events = [true, false, true, false]
    cross(frame)
    assert.equal(frame.revision, 1)
    live.dispose()
    runtime.dispose()
    panName = 'morphPan'
    const pan = m.scene(s => {
        const touch = s.pan(host())
        s.bind(morph, { value: touch.x.div(80).clamp(0, 1) })
        touch.release({ cases: [{ when: touch.x.gte(40), key: 'next', to: { x: 80 } }],
            fallback: { key: 'restore', to: { x: 0 } } })
    })
    assert.equal(pan.path, 'ios', pan.reason)
    pan.dispose()
    for (const [mode, config] of Object.entries({
        dots: { via: 'dots' }, capsule: { via: 'capsule' }, fade: { effect: 'crossfade' },
        custom: { via: [{ at: .35, shape: { ellipses: [{ x: .5, y: .5, radiusX: .1, radiusY: .3 }] } },
            { at: .65, shape: 'capsule' }] }
    })) {
        assert.equal(m.morphText({ ...host(), name: mode }, { ...options, ...config }).path, 'ios')
    }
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
<key>CADisableMinimumFrameDurationOnPhone</key><true/>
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
    // 管道模式下模拟器可能只打印进程 ID，使用终端模式保留 UIKit 宿主的逐项断言。
    const output = run('simctl', 'launch', '--console-pty', device, id)
    console.log(output)
    assert.match(output, /MIO_MOTION_OK/)
} finally {
    try {
        if (installed) run('simctl', 'uninstall', device, id)
    } finally {
        rmSync(folder, { recursive: true, force: true })
    }
}
