// 可选浏览器回归。Node 22.18+ 和本机 Chrome / Edge，不启动 Web 服务，不使用现有浏览器配置。
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { tmpdir } from 'node:os'
import { join, posix, sep } from 'node:path'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { mioSource, preprocess } from './runtime.mjs'

// 用与脚本回归相同的条件展开，将实际模块注入空白页，浏览器负责动画、合成样式和指针捕获。
function sources() {
    const imports = {}
    function add(name, file) {
        // data URL 没有相对路径基准，按源文件目录解析跨目录导入。
        const code = stripTypeScriptTypes(preprocess(file, new Set(['WEB'])))
            .replace(/\bfrom\s+['"](\.{1,2}\/[^'"]+)['"]/g, (_, path) => "from 'motion/" + posix.join(posix.dirname(name), path) + "'")
        imports['motion/' + name] = 'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
    }
    const dir = mioSource('shared/mio/motion/')
    for (const path of readdirSync(dir, { recursive: true })) {
        const file = path.split(sep).join('/')
        if (file.endsWith('.ts')) add(file.slice(0, -3), new URL(file, dir))
    }
    add('deck', new URL('../../laboratory/motion/swipe-deck.ts', import.meta.url))
    return { imports }
}

function browser(t) {
    const path = process.env.MIO_BROWSER ?? [
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
    ].find(existsSync)
    assert.ok(path && existsSync(path), '请将 MIO_BROWSER 设为 Chrome 或 Edge 可执行文件路径')
    const dir = mkdtempSync(join(tmpdir(), 'mio-browser-'))
    const proc = spawn(path, ['--headless=new', '--no-first-run', '--no-default-browser-check',
        '--disable-extensions', '--disable-background-networking', '--user-data-dir=' + dir,
        '--remote-debugging-pipe', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })
    let sequence = 0, buffer = ''
    const pending = new Map()
    const closed = once(proc, 'close')
    t.after(async () => {
        proc.kill()
        try { await closed } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }) }
    })
    proc.on('close', code => {
        for (const request of pending.values()) request.reject(new Error('浏览器提前退出 ' + code))
    })
    // Chromium 的调试管道以零字节分隔 JSON 消息。
    proc.stdio[4].setEncoding('utf8').on('data', chunk => {
        const messages = (buffer + chunk).split('\0')
        buffer = messages.pop()
        for (const message of messages) {
            const { id, error, result } = JSON.parse(message)
            const request = pending.get(id)
            if (!request) continue
            pending.delete(id)
            if (error) request.reject(new Error(error.message))
            else request.resolve(result)
        }
    })
    return (method, params, sessionId) => new Promise((resolve, reject) => {
        const id = ++sequence
        pending.set(id, { resolve, reject })
        proc.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0')
    })
}

async function page(t) {
    const send = browser(t)
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
    const call = (name, params) => send(name, params, sessionId)
    async function evaluate(expression) {
        const { result, exceptionDetails } = await call('Runtime.evaluate', {
            expression, returnByValue: true, awaitPromise: true
        })
        if (exceptionDetails) throw new Error(result.description ?? exceptionDetails.text)
        return result.value
    }
    async function until(condition) {
        for (let i = 0; i < 120; i++) {
            if (await evaluate(condition)) return
            await delay(20)
        }
        assert.fail('等待浏览器更新超时 ' + condition)
    }
    await call('Emulation.setTouchEmulationEnabled', { enabled: true })
    await evaluate(`(async () => {
        const map = document.createElement('script')
        map.type = 'importmap'
        map.textContent = JSON.stringify(${JSON.stringify(sources())})
        document.head.append(map)
    })()`)
    return { call, evaluate, until }
}

test('真实 Web Animations 同步多节点，中断后接续，触摸取消后还能斜拖选择', { timeout: 20000 }, async t => {
    const { call, evaluate, until } = await page(t)
    await evaluate(`(async () => {
        const { createMotion } = await import('motion/index')
        const { bindDeck } = await import('motion/deck')
        const fx = createMotion(), x = fx.value(0), events = []
        const area = document.body.appendChild(document.createElement('div'))
        area.style.cssText = 'width:300px;height:240px'
        const nodes = { area }
        for (const key of ['front', 'back', 'left', 'right', 'down']) nodes[key] = area.appendChild(document.createElement('div'))
        const { front, back } = nodes
        const xy = () => {
            const m = new DOMMatrix(getComputedStyle(front).transform)
            return [m.m41, m.m42]
        }
        const group = fx.scene(s => {
            s.bind(front, { x: x.mul(100) })
            s.bind(back, { opacity: x })
            s.on(x.gte(.5), 'enter', () => events.push('enter'))
        })
        const state = () => [group.path, xy()[0], +getComputedStyle(back).opacity, events.slice()]
        const start = () => x.to(1, { duration: 800, ease: 'linear',
            onFallback: () => events.push('fallback'), onComplete: () => events.push('done') })
        const deck = () => {
            group.dispose()
            fx.set(back, { opacity: 1 })
            events.length = 0
            return bindDeck(fx, nodes, 52, 380, key => events.push(key), err => events.push(err)).path
        }
        Object.assign(window, { fx, x, events, nodes, xy, state, start, deck })
    })()`)
    await evaluate('window.job = start(); void 0')
    await until('xy()[0] > 0')
    const [path, position, opacity] = await evaluate('state()')
    assert.equal(path, 'web')
    assert.ok(position > 0 && position < 100 && Math.abs(position - opacity * 100) < .02)
    const snapshot = await evaluate('job.pause(); x.snapshot()')
    assert.equal(snapshot.source, 'web-animation')
    const paused = await evaluate('state()')
    await delay(70)
    assert.deepEqual(await evaluate('state()'), paused)
    await evaluate('job.resume(); nodes.front.getAnimations()[0].cancel()')
    await until("job.state === 'finished'")
    assert.deepEqual(await evaluate('state()'), ['script', 100, 1, ['fallback', 'enter', 'done']])
    // 在确切时刻读取浏览器合成结果，避开显示器刷新率对短脉冲的影响。
    const pulse = await evaluate(`(() => {
        const target = document.body.appendChild(document.createElement('div'))
        const v = fx.value(0)
        const scene = fx.scene(s => s.bind(target, {
            opacity: v.map([3.8, 4], [0, 1]).sub(v.map([4, 4.2], [0, 1]))
        }))
        v.to(100, { duration: 400, ease: 'linear' })
        const animation = target.getAnimations()[0]
        animation.pause()
        const levels = [14, 16, 18].map(ms => {
            animation.currentTime = ms
            return +getComputedStyle(target).opacity
        })
        scene.dispose()
        v.stop()
        target.remove()
        return levels
    })()`)
    assert.deepEqual(pulse, [0, 1, 0])
    assert.equal(await evaluate('deck()'), 'web')
    const touch = (type, x, y) => call('Input.dispatchTouchEvent', {
        type: 'touch' + type, touchPoints: x == null ? [] : [{ id: 1, x, y }]
    })
    await touch('Start', 100, 80)
    await touch('Move', 180, 140)
    await until('xy()[0] === 80')
    assert.deepEqual(await evaluate('xy()'), [80, 60])
    await touch('Cancel')
    await until('xy()[0] === 0 && xy()[1] === 0')
    assert.deepEqual(await evaluate('[xy(), events]'), [[0, 0], []])
    await touch('Start', 100, 80)
    await touch('Move', 180, 140)
    await touch('Move', 180, 180)
    await touch('End')
    await until('xy()[1] === 380')
    assert.deepEqual(await evaluate('[xy(), events]'), [[80, 380], ['下']])
    assert.deepEqual(await evaluate('fx.dispose(); [document.getAnimations().length, nodes.area.style.touchAction]'), [0, ''])
})

test('真实 Web 逐帧核对文字与遮罩位置，暂停、反向和释放保留宿主的内容和样式', { timeout: 20000 }, async t => {
    const { evaluate, until } = await page(t)
    await evaluate(`(async () => {
        const { createMotion } = await import('motion/index')
        const fx = createMotion()
        const text = document.body.appendChild(document.createElement('div'))
        text.textContent = '正在思考下一步'
        text.style.cssText = 'width:200px;font:20px sans-serif;color:green;background-position:10% 25%'
        const from = { colors: ['#456', '#abc', '#456'], width: .5, position: -.25 }
        const paint = fx.gradient(text, { ...from, clip: 'text' }, { position: 1.25 })
        const mask = fx.mask(text, { ...from, colors: ['#0000', '#000f', '#0000'] }, { position: 1.25 })
        const job = fx.to([paint, mask], { value: 1, duration: 1600, ease: 'linear', repeat: -1 })
        const positions = () => {
            const style = getComputedStyle(text)
            return [parseFloat(style.backgroundPosition), parseFloat(style.maskPosition)]
        }
        Object.assign(window, { fx, text, paint, mask, job, positions })
    })()`)
    assert.deepEqual(await evaluate(`[job.path, text.childNodes.length, text.getAnimations().length,
        getComputedStyle(text).backgroundClip, getComputedStyle(text).webkitTextFillColor]`),
        ['web', 1, 2, 'text', 'rgba(0, 0, 0, 0)'])
    await until('positions()[0] < 80 && positions()[0] > 15')
    const [x, y] = await evaluate('positions()')
    assert.ok(Math.abs(x - y) < .05, '同一帧内文字和遮罩同步')
    assert.deepEqual(await evaluate('job.pause(); job.seek(800); positions()'), [50, 50])
    assert.equal(await evaluate('text.getAnimations().length'), 0)
    await delay(40)
    assert.deepEqual(await evaluate('positions()'), [50, 50])
    await evaluate("text.textContent = '新文字'; job.reverse(); job.resume()")
    await until('positions()[0] > 53')
    assert.deepEqual(await evaluate(`paint.dispose(); [job.state, mask.active, text.getAnimations().length,
        text.style.backgroundPosition, text.style.webkitTextFillColor, text.textContent]`),
        ['cancelled', true, 0, '10% 25%', '', '新文字'])
    assert.deepEqual(await evaluate(`fx.dispose(); [text.style.maskImage, text.style.maskPosition,
        text.style.backgroundImage, text.style.backgroundClip, getComputedStyle(text).color]`),
        ['', '', '', '', 'rgb(0, 128, 0)'])
})

test('真实 Canvas 的等位数字、交叉淡化、连接形态、渐变虚化和换文', { timeout: 20000 }, async t => {
    const { evaluate, until } = await page(t)
    const result = await evaluate(`(async () => {
        const { createMotion } = await import('motion/index')
        const fx = createMotion()
        const host = document.body.appendChild(document.createElement('canvas'))
        const context = host.getContext('2d', { willReadFrequently: true })
        const opts = { context, width: 144, height: 72, pixelRatio: 2, fontSize: 36, from: '123', to: '456' }
        const read = () => context.getImageData(0, 0, host.width, host.height).data.filter((v, i) => i%4 === 3)
        const equal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i])
        const runs = () => {
            const bits = read().slice(72*288,73*288)
            return bits.filter((v,i) => v>=128 && bits[i-1]<128).length
        }
        const morph = fx.morphText(host, opts)
        if (!morph.active) throw new Error(morph.reason)
        const a = read()
        const play = fx.to(morph, { value: 1, duration: 600, ease: 'linear' })
        play.pause()
        play.seek(300)
        const connected = runs()
        play.seek(600)
        const b = read()
        const fade = fx.morphText(host, { ...opts, effect: 'crossfade' })
        const start = equal(a, read())
        fx.set(fade,{value:.5})
        const half = read().every((v,i) => Math.abs(v-(a[i]+b[i])*.5)<=1)
        fx.set(fade,{value:1})
        const end = equal(b,read())
        const digits = fx.morphText(host, { ...opts, via:'dots', fill:{colors:['#0055ff','#ff0055']} })
        fx.set(digits,{value:.5})
        const dots = runs(), pixels = context.getImageData(0,0,288,144).data
        const chroma = pixels[(72*288+94)*4]<pixels[(72*288+194)*4]
        fx.set(digits,{blur:3})
        const soft = read(), visible = soft.filter(v=>v>0).length
        const same = digits.retarget('789') && equal(soft,read())
        const mask = fx.mask(host, { colors: ['#0000','#000f','#0000'], width: .6, position: 0 }, { position: 1 })
        const job = fx.timeline()
            .to(digits, { value: 1, blur: 0, duration: 180 }, 0)
            .to(mask, { value: 1, duration: 180 }, 0)
            .to(host, { opacity: .9, duration: 180 }, 0).play()
        Object.assign(window,{fx,job,digits,mask,read,host,b,equal})
        return [connected, dots, start, end, half, chroma, same, visible > a.filter(v=>v>0).length,
            play.state, !morph.active, !fade.active]
    })()`)
    assert.deepEqual(result, [1, 3, true, true, true, true, true, true, 'cancelled', true, true])
    await until("job.state === 'finished'")
    assert.deepEqual(await evaluate(`[digits.value, digits.blur, equal(b,read()), digits.path, mask.value,
        getComputedStyle(host).maskImage !== 'none', +getComputedStyle(host).opacity]`), [1, 0, false, 'web', 1, true, .9])
    assert.deepEqual(await evaluate(`fx.dispose(); [digits.active, mask.active, host.style.maskImage,
        host.width, host.height, read().some(v=>v>0)]`), [false, false, '', 300, 150, false])
})
