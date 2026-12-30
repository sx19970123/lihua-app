// node --test scripts/test-captcha.mjs。使用真实 Motion 时钟接口与 Vue 生命周期，业务请求和计算均由本地替身完成。
import assert from 'node:assert/strict'
import { registerHooks, stripTypeScriptTypes } from 'node:module'
import { before, test } from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { compile, proxyRefs, ref } from 'vue'
import { frameClock } from './mio-tests/motion-view.mjs'
import { mioSource, mount, preprocess } from './mio-tests/runtime.mjs'
import { CAPTCHA_PREVIEW, createCaptchaContext } from '../components/captcha/captcha-context.ts'
import { createPreview, topics } from '../pages/component/captcha/demo.ts'

const { createMotionEngine } = await import(mioSource('shared/mio/motion/core/engine.ts'))
const draws = [], checks = [], jobs = []
let createCaptchaCard, createCaptchaFlow, createCaptchaDrag, createWebDrag

before(async () => {
    const source = name => new URL('../components/captcha/' + name + '.ts', import.meta.url)
    const card = source('captcha-card'), flow = source('captcha-flow'), drag = source('captcha-drag')
    const web = new URL(drag.href + '?web')
    const hook = registerHooks({
        resolve(id, context, next) {
            if ([card.href, flow.href].includes(context.parentURL) && id === './captcha-context') {
                return { url: source('captcha-context').href, shortCircuit: true }
            }
            if ((context.parentURL === flow.href && id === '@/api/system/captcha/captcha') ||
                ([drag.href, web.href].includes(context.parentURL) && id === './pow/index')) {
                return { url: import.meta.url, shortCircuit: true }
            }
            return next(id, context)
        },
        load(url, context, next) {
            if (![flow.href, drag.href, web.href].includes(url)) return next(url, context)
            const target = url === web.href ? new Set(['WEB']) : undefined
            return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(preprocess(new URL(url), target)) }
        }
    })
    try {
        createCaptchaCard = (await import(card)).createCaptchaCard
        createCaptchaFlow = (await import(flow)).createCaptchaFlow
        createCaptchaDrag = (await import(drag)).createCaptchaDrag
        createWebDrag = (await import(web)).createCaptchaDrag
    } finally {
        hook.deregister()
    }
})

// 测试逐个决定响应顺序。
function pending(queue, request) {
    const job = Promise.withResolvers()
    queue.push({ ...job, request })
    return job.promise
}

export const getCaptchaData = () => pending(draws)
export const check = request => pending(checks, request)
export function solvePow() {
    const result = pending(jobs)
    const job = jobs.at(-1)
    return { result, cancel: () => { job.cancelled = true } }
}

function element() {
    const listeners = {}
    return {
        listeners,
        addEventListener(name, fn) { listeners[name] = fn },
        removeEventListener(name) { delete listeners[name] },
        style: { setProperty(key, value) { this[key] = value } },
        get x() { return parseFloat(this.style.transform.split('(')[1]) },
        get angle() { return parseFloat(this.style.transform.split('rotate(')[1]) }
    }
}

// 模拟面板起播与落位两个事件，题目数据可在二者之间返回。
async function dialog(t, instant = true, preview = null, drag = createCaptchaDrag) {
    draws.length = checks.length = jobs.length = 0
    const { clock, frames, advance } = frameClock()
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 })
    globalThis.uni.hideKeyboard = () => {}
    const reduced = ref(instant), hidden = ref(false), resize = ref(0), measured = [], opacity = []
    const vm = await mount(t, 'components/captcha/index.uvue', {}, {
        CAPTCHA_PREVIEW, createCaptchaCard, createCaptchaContext, createCaptchaFlow, createCaptchaDrag: drag,
        inject: (key, fallback) => key === CAPTCHA_PREVIEW ? preview : fallback,
        createMotion: () => createMotionEngine({}, undefined, clock),
        createCaptchaMeasure: () => ({ measureMask: () => pending(measured) }),
        useFormFactor: () => ({ events: resize }), useMioTheme: () => ({ isDark: false }),
        useReducedMotion: () => reduced, usePageHidden: () => hidden,
        useMioConfig: () => ({ get() {} }), onBackPress() {}, onPageHide() {}, onPageShow() {}
    })
    const { state } = vm
    state.mask.value = { setProgress(value) { opacity.push(value) } }
    for (const name of ['cardEl', 'contentEl', 'unitEl', 'fillEl', 'thumbEl', 'sliderEl', 'powHit']) {
        state[name].value = element()
    }
    state.open()
    state.rendered.value = true
    return { ...vm, reduced, hidden, resize, measured, opacity, frames, advance: async ms => { advance(ms); await flush() } }
}

const ENTER_MS = 32 + 380

// 发回当前题目，等待响应式更新和挂载完成。
async function draw(id, type = 'SLIDER') {
    draws.shift().resolve({ code: 200, data: { id, type, data: { POW: [] } } })
    await flush()
}

test('退场中重开，上一轮取题和退场通知均不能清空新题', async t => {
    const { state: s, opacity } = await dialog(t)
    const old = draws.shift()
    s.close()
    s.open()
    await draw('new', 'ROTATE')
    s.finishClose()
    s.finishEnter()
    old.resolve({ code: 200, data: { id: 'old' } })
    await flush()
    assert.equal(s.captchaId.value, 'new')
    assert.equal(s.rendered.value, true)
    assert.deepEqual(opacity, [1])
    assert.match(s.instruction.value, /转正/)
    s.close()
    s.finishClose()
    assert.equal(s.rendered.value, false)
    assert.equal(s.captchaId.value, '')
})

test('提示随题面滑入，拖动保持原位，途中减动立即落位且恢复后不重播', async t => {
    const { state: s, reduced, advance, frames } = await dialog(t, false)
    await draw('first')
    assert.equal(s.trackText.value, '向右拖动完成验证')
    assert.equal(s.textActive.value, false)
    await advance(80)
    assert.ok(s.contentEl.value.x < 0 && s.contentEl.value.x > -288)
    reduced.value = true
    await flush()
    assert.equal(s.trackText.value, '向右拖动完成验证')
    s.ctx.dragging.value = true
    assert.equal(s.trackText.value, '向右拖动完成验证')
    assert.equal(s.hintStyle.value, '')
    assert.equal(s.pauseHint.value, true)
    s.ctx.dragging.value = false
    assert.equal(s.pauseHint.value, false)
    reduced.value = false
    await flush()
    assert.equal(s.contentEl.value.x, 0)
    assert.equal(frames.size, 0)
    assert.equal(s.canRefresh.value, true)
})

test('刷新后上一题校验晚到，不显示旧成功、不关闭或重复提交', async t => {
    const { state: s, events } = await dialog(t)
    await draw('a')
    s.ctx.flow.submitCaptcha('a', {})
    s.ctx.flow.submitCaptcha('a', {})
    assert.equal(checks.length, 1)
    assert.match(s.trackText.value, /正在验证/)
    assert.equal(s.pauseHint.value, true)
    s.refresh()
    s.refresh()
    assert.equal(draws.length, 1)
    await draw('b', 'CONCAT')
    checks.shift().resolve({ code: 200, success: true, data: { id: 'old' } })
    await flush()
    t.mock.timers.tick(2000)
    assert.equal(s.showResult.value, false)
    assert.equal(s.visible.value, true)
    assert.deepEqual(events, [])
    assert.equal(s.captchaId.value, 'b')
})

test('点选坐标等待弹窗落位，窗口变化后只接收最后一次量测', async t => {
    const { state: s, measured, resize } = await dialog(t)
    await draw('a', 'WORD_IMAGE_CLICK')
    assert.equal(measured.length, 0)
    s.finishEnter()
    await flush()
    assert.equal(s.blocked.value, true)
    resize.value++
    await flush()
    measured[1].resolve({ left: 20, top: 60 })
    await flush()
    measured[0].resolve({ left: 0, top: 0 })
    await flush()
    assert.deepEqual(s.ctx.maskRect, { left: 20, top: 60 })
    assert.equal(s.blocked.value, false)
})

test('失败保留到自动换题，进度直接更新，成功按原时长停留且只通知一次', async t => {
    const { state: s, events } = await dialog(t)
    await draw('a')
    s.ctx.flow.submitCaptcha('a', {})
    checks.shift().resolve({ code: 4001 })
    await flush()
    assert.equal(s.resultMsg.value, '验证失败，请重试')
    t.mock.timers.tick(1199)
    assert.equal(draws.length, 0)
    t.mock.timers.tick(1)
    await draw('b', 'POW')
    assert.equal(s.resultMsg.value, '')
    s.powPhase.value = 'mining'
    s.ctx.powShowProgress.value = true
    s.ctx.powProgress.value = 75
    assert.match(s.trackText.value, /75%/)
    s.ctx.flow.submitCaptcha('b', {})
    checks.shift().resolve({ code: 200, success: true, data: { id: 'receipt' } })
    await flush()
    assert.equal(s.resultMsg.value, '验证成功')
    t.mock.timers.tick(999)
    assert.deepEqual(events, [])
    t.mock.timers.tick(1)
    s.finishClose()
    assert.deepEqual(events, [['success', 'receipt']])
})

test('结果展示期间卸载，清除倒计时和迟到回调', async t => {
    const { state: s, unmount, events } = await dialog(t)
    await draw('a')
    s.ctx.flow.submitCaptcha('a', {})
    checks.shift().resolve({ code: 200, success: true })
    await flush()
    unmount()
    t.mock.timers.tick(1200)
    assert.deepEqual(events, [])
    assert.equal(s.ctx.verifyTimer, undefined)
})

function point(x, identifier = 1) {
    const p = { screenX: x, clientX: x, clientY: 0, identifier }
    return { changedTouches: [p], touches: [p], preventDefault() {} }
}

for (const type of ['SLIDER', 'CONCAT', 'ROTATE']) {
    test(type + ' 共享位移，取消后整组回弹，副指不结束拖动，重试只提交新轨迹', async t => {
        const { state: s, advance, frames } = await dialog(t, false)
        await draw('a', type)
        await advance(ENTER_MS)
        const offsets = x => {
            assert.equal(s.unitEl.value.x, x)
            assert.equal(s.fillEl.value.x, x)
            if (type === 'ROTATE') assert.ok(Math.abs(s.sliderEl.value.angle - x / 248 * 360) < 1e-6)
            else assert.equal(s.sliderEl.value.x, x)
        }
        s.onDragStart(point(30))
        s.onDragMove(point(154))
        s.onDragStart(point(200, 2))
        s.onDragMove(point(220, 2))
        s.onDragEnd(point(220, 2))
        offsets(124)
        assert.equal(s.trackArr.value.length, 2)
        s.onDragCancel(point(154))
        s.onDragEnd(point(154))
        await advance(70)
        assert.ok(s.unitEl.value.x > 0 && s.unitEl.value.x < 124)
        offsets(s.unitEl.value.x)
        await advance(130)
        offsets(0)
        assert.equal(frames.size, 0)
        assert.deepEqual(s.trackArr.value, [])
        assert.equal(checks.length, 0)
        s.onDragStart(point(40))
        t.mock.timers.tick(16)
        s.onDragMove(point(36))
        offsets(0)
        t.mock.timers.tick(24)
        s.onDragMove(point(400))
        offsets(248)
        t.mock.timers.tick(22)
        s.onDragMove(point(139.5))
        offsets(99.5)
        t.mock.timers.tick(5)
        s.onDragEnd(point(150))
        s.onDragEnd(point(150))
        assert.equal(checks.length, 1)
        const { data } = checks[0].request
        assert.equal(data.bgImageWidth, type === 'ROTATE' ? 248 : 288)
        assert.equal(data.stopTime - data.startTime, 67)
        assert.deepEqual(data.trackList.map(p => [p.type, p.x, p.t]), [
            ['down', 0, 0], ['move', 0, 16], ['move', 248, 40], ['move', 99.5, 62], ['up', 99.5, 67]
        ])
    })
}

test('POW 未到末端松手回弹，再抓取接续当前帧，拖满只启动一次验证', async t => {
    const { state: s, advance, frames } = await dialog(t, false)
    await draw('pow', 'POW')
    await advance(140)
    const height = parseFloat(s.cardEl.value.style.height)
    assert.ok(height > 136 && height < 298)
    assert.ok(s.contentEl.value.x < 0 && s.contentEl.value.x > -288)
    assert.equal(s.optsHold.value, true)
    await advance(160)
    assert.equal(s.cardHeight.value, 136)
    assert.equal(s.optsHold.value, true)
    await advance(ENTER_MS - 300)
    const hit = s.powHit.value.listeners
    hit.touchstart(point(15))
    hit.touchmove(point(195))
    assert.equal(s.unitEl.value.x, 180)
    assert.equal(s.fillEl.value.x, 180)
    assert.equal(s.pauseHint.value, true)
    assert.equal(s.trackText.value, '向右拖动完成验证')
    assert.equal(s.hintStyle.value, '')
    hit.touchend(point(195))
    await advance(70)
    const x = s.unitEl.value.x
    assert.ok(x > 0 && x < 180)
    assert.equal(jobs.length, 0)
    hit.touchstart(point(x + 15))
    hit.touchmove(point(x + 35))
    await advance(410)
    assert.ok(Math.abs(s.unitEl.value.x - x - 20) < 1e-6)
    hit.touchmove(point(340))
    assert.equal(jobs.length, 0)
    hit.touchend(point(340))
    assert.equal(s.unitEl.value.x, 248)
    assert.equal(s.powPhase.value, 'mining')
    hit.touchstart(point(0))
    hit.touchmove(point(300))
    hit.touchend(point(300))
    assert.equal(jobs.length, 1)
    assert.deepEqual(s.trackArr.value, [])
    s.close()
    assert.equal(jobs[0].cancelled, true)
    jobs[0].resolve('stale')
    await flush()
    assert.equal(checks.length, 0)
    assert.deepEqual(hit, {})
    assert.equal(frames.size, 0)
})

test('减少动效时仍支持拖动，取消不提交，换题解绑旧热区', async t => {
    const { state: s, frames } = await dialog(t)
    await draw('pow', 'POW')
    const hit = s.powHit.value.listeners
    hit.touchstart(point(16))
    hit.touchmove(point(180))
    assert.equal(s.unitEl.value.x, 164)
    assert.equal(s.fillEl.value.x, 164)
    hit.touchend(point(180))
    assert.equal(s.unitEl.value.x, 0)
    assert.equal(frames.size, 0)
    hit.touchstart(point(16))
    hit.touchmove(point(290))
    hit.touchcancel(point(290))
    assert.equal(jobs.length, 0)
    assert.equal(s.unitEl.value.x, 0)
    assert.equal(frames.size, 0)
    s.refresh()
    assert.deepEqual(hit, {})
    await draw('new', 'CONCAT')
    s.onDragStart(point(25))
    s.onDragMove(point(125))
    s.onDragCancel(point(125))
    assert.equal(s.sliderEl.value.x, 0)
    assert.equal(frames.size, 0)
    assert.equal(checks.length, 0)
})

test('刷新时旧题向右滑出，新题从左滑入并复用首开轨迹，落位后开启扫光和交互', async t => {
    const { state: s, advance } = await dialog(t, false)
    const sampleEnter = async () => {
        assert.equal(s.slidePhase.value, 'in')
        assert.equal(s.trackText.value, '向右拖动完成验证')
        await advance(32)
        const width = s.ctx.CONTENT_WIDTH
        const travel = () => width + s.contentEl.value.x
        assert.equal(travel(), 0)
        const samples = []
        // 迁移前 iOS 录屏在 100、150、250、300 毫秒时露出的题面宽度。
        for (const [step, px] of [[100, 89], [50, 149], [100, 245], [50, 265]]) {
            await advance(step)
            samples.push(travel())
            assert.ok(Math.abs(travel() - px) < 6, travel() + ' / ' + px)
        }
        assert.equal(s.textActive.value, false)
        assert.equal(s.canRefresh.value, false)
        await advance(80)
        assert.equal(s.contentEl.value.x, 0)
        assert.equal(s.textActive.value, true)
        assert.equal(s.trackText.value, '向右拖动完成验证')
        assert.equal(s.canRefresh.value, true)
        return samples
    }
    await draw('first')
    const first = await sampleEnter()
    s.refresh()
    await draw('next')
    await advance(150)
    assert.ok(s.contentEl.value.x > s.ctx.CONTENT_WIDTH / 2)
    // iOS 在滑出中途切回整行排版，会把原生渐变文字拉宽。
    assert.equal(s.textActive.value, true)
    await advance(150)
    assert.equal(s.textActive.value, false)
    assert.deepEqual(await sampleEnter(), first)
    s.close()
    assert.equal(s.textActive.value, true)
    s.finishClose()
    assert.equal(s.textActive.value, false)
})

test('锁屏由 Text 暂停扫光，验证码保留提示排版，减动仍可停播', async t => {
    const { state: s, hidden, reduced, advance } = await dialog(t, false)
    await draw('first')
    await advance(ENTER_MS)
    for (const away of [true, false, true, false]) {
        hidden.value = away
        await flush()
        assert.equal(s.instant.value, away)
        assert.equal(s.textActive.value, true)
        assert.equal(s.pauseHint.value, false)
        assert.equal(s.trackText.value, '向右拖动完成验证')
    }
    reduced.value = true
    await flush()
    assert.equal(s.textActive.value, false)
})

test('顶部操作区按原版淡入淡出，减动切换立即完成', async t => {
    const { state: s, advance, reduced, frames } = await dialog(t, false)
    const actions = element()
    s.actionsEl.value = actions
    await draw('first')
    await advance(ENTER_MS)
    const opacity = () => Number(actions.style.opacity)
    await advance(100)
    assert.ok(opacity() > 0.76 && opacity() < 0.84)
    await advance(100)
    assert.equal(opacity(), 1)
    s.refresh()
    await draw('next')
    await advance(100)
    assert.ok(opacity() > 0.16 && opacity() < 0.24)
    await advance(100)
    assert.equal(opacity(), 0)
    await advance(100)
    await advance(ENTER_MS)
    await advance(50)
    reduced.value = true
    await flush()
    assert.equal(opacity(), 1)
    assert.equal(frames.size, 0)
})

test('跨类型换题等待实际播放完成，关闭后中断的旧题不得再次接管', async t => {
    const { state: s, advance, frames } = await dialog(t, false)
    await draw('1')
    await advance(ENTER_MS)
    s.refresh()
    await draw('2', 'POW')
    t.mock.timers.tick(5000)
    assert.equal(s.slidePhase.value, 'out')
    await advance(220)
    assert.equal(s.slidePhase.value, 'out')
    await advance(80)
    assert.equal(s.slidePhase.value, 'waiting')
    assert.equal(s.captchaLoading.value, false)
    assert.equal(s.optsHold.value, true)
    await advance(80)
    const height = parseFloat(s.cardEl.value.style.height)
    assert.ok(height > 136 && height < 298)
    await advance(20)
    assert.equal(s.slidePhase.value, 'in')
    assert.equal(s.cardHeight.value, 136)
    s.close()
    s.open()
    await draw('3', 'ROTATE')
    await advance(ENTER_MS)
    assert.equal(s.captchaId.value, '3')
    assert.equal(s.cardHeight.value, 298)
    assert.deepEqual(s.powHit.value.listeners, {})
    assert.equal(frames.size, 0)
})

test('刷新请求在旧题滑出期间拒绝，回到可重试的错误态', async t => {
    const { state: s, advance, frames } = await dialog(t, false)
    await draw('1')
    await advance(ENTER_MS)
    s.refresh()
    t.mock.method(console, 'error', () => {})
    draws.shift().reject(new Error('offline'))
    await flush()
    assert.ok(s.loadingError.value)
    assert.equal(s.slidePhase.value, 'idle')
    assert.equal(frames.size, 0)
    s.refresh()
    await draw('2')
    await advance(ENTER_MS)
    assert.equal(s.captchaId.value, '2')
    assert.equal(s.canRefresh.value, true)
})

test('请求慢于滑出才显示加载提示，等待期间关闭不再挂载新题', async t => {
    const { state: s, advance, frames } = await dialog(t, false)
    await draw('old', 'POW')
    await advance(ENTER_MS)
    s.refresh()
    await advance(299)
    assert.equal(s.captchaLoading.value, false)
    await advance(1)
    assert.equal(s.contentEl.value.x, s.ctx.CONTENT_WIDTH)
    assert.equal(s.captchaLoading.value, true)
    assert.equal(s.cardHeight.value, 136)
    s.close()
    s.finishClose()
    await draw('late')
    assert.equal(s.captchaId.value, '')
    assert.equal(s.captchaLoading.value, false)
    assert.equal(frames.size, 0)
})

for (const success of [false, true]) {
    test('解锁后同一题收到' + (success ? '成功' : '失败') + '结果，色带仍从左向右铺开', async t => {
        const { state: s, hidden, advance } = await dialog(t, false)
        await draw('resume')
        await advance(ENTER_MS)
        hidden.value = true
        await flush()
        hidden.value = false
        await flush()
        s.ctx.flow.submitCaptcha('resume', {})
        checks.shift().resolve({ code: success ? 200 : 4001, success })
        await flush()

        // 从实际模板读取结果组件的绑定，防止误用换题期间锁定的减动状态。
        const source = preprocess(new URL('../components/captcha/index.uvue', import.meta.url))
        const tag = source.match(/<CaptchaFeedback :hint=[^>]+\/>/)[0]
        const render = compile(tag, { isCustomElement: () => true })
        const { props } = render(proxyRefs(s), [])
        assert.equal(props.ok, success)
        assert.ok(props.result)
        const timer = frameClock()
        const { state } = await mount(t, 'components/captcha/captcha-feedback.uvue', props, {
            createMotion: () => createMotionEngine({}, undefined, timer.clock),
            useMioConfig: () => ({ get() {} }), useMioTheme: () => ({ isDark: false })
        })
        const band = element()
        state.caption.value = element()
        state.band.value = band
        await flush()
        timer.advance(100)
        assert.ok(band.x > -288 && band.x < 0)
        timer.advance(450)
        assert.equal(state.landed.value, true)
    })
}

for (const image of [false, true]) {
    test((image ? '点字' : '滑动') + '结果保持原版色带与文字节奏，减动时直接完成', async t => {
        const { clock, frames, advance } = frameClock()
        const { state, props } = await mount(t, 'components/captcha/captcha-feedback.uvue',
            { active: true, still: false, image, result: '', ok: false }, {
                createMotion: () => createMotionEngine({}, undefined, clock),
                useMioConfig: () => ({ get() {} }), useMioTheme: () => ({ isDark: false })
            })
        const band = element(), caption = element()
        state.caption.value = caption
        props.result = '验证失败，请重试'
        state.band.value = band
        await flush()
        const y = node => parseFloat(node.style.transform.split(',')[1])
        const offset = () => image ? y(band) : -band.x
        advance(100)
        assert.ok(offset() > 0 && offset() < (image ? 24 : 288))
        if (image) {
            assert.equal(y(caption), y(band))
            assert.equal(Number(caption.style.opacity), 1)
            advance(100)
            assert.equal(y(caption), 0)
        } else {
            assert.equal(caption.style.transform, undefined)
            advance(150)
            assert.equal(Math.abs(offset()), 0)
            assert.equal(Number(caption.style.opacity), 0)
            advance(150)
            assert.ok(Math.abs(Number(caption.style.opacity) - 0.8) < 0.03)
            advance(150)
        }
        assert.equal(Number(caption.style.opacity), 1)
        assert.equal(Math.abs(offset()), 0)
        assert.equal(state.landed.value, true)
        assert.equal(frames.size, 0)

        state.band.value = null
        await flush()
        props.ok = true
        props.result = '验证成功'
        state.band.value = band
        await flush()
        advance(45)
        props.still = true
        await flush()
        assert.equal(Math.abs(offset()), 0)
        assert.equal(Number(caption.style.opacity), 1)
        assert.equal(frames.size, 0)
    })
}

test('高度动画半途关闭再重开，复用的卡片必须显式恢复完整高度', async t => {
    const { state: s, advance } = await dialog(t, false)
    await draw('p', 'POW')
    await advance(80)
    assert.ok(parseFloat(s.cardEl.value.style.height) < 298)
    s.close()
    s.open()
    await draw('s', 'SLIDER')
    await advance(ENTER_MS)
    assert.equal(s.cardEl.value.style.height, '298px')
    assert.equal(s.optsHold.value, false)
})

test('图形题校验提示避开滑块，切后台丢弃未完成拖动并释放 Motion', async t => {
    const { state: s, hidden, advance, frames } = await dialog(t, false)
    await draw('p', 'SLIDER')
    await advance(ENTER_MS)
    s.onDragStart(point(10))
    s.onDragMove(point(115))
    assert.equal(s.hintStyle.value, '')
    hidden.value = true
    await flush()
    s.onDragEnd(point(115))
    assert.deepEqual(s.trackArr.value, [])
    assert.equal(frames.size, 0)
    assert.equal(checks.length, 0)
    hidden.value = false
    await flush()
    assert.equal(s.unitEl.value.x, 0)
    s.onDragStart(point(10))
    s.onDragMove(point(115))
    s.onDragEnd(point(115))
    assert.equal(s.hintStyle.value, 'left:145px')
    assert.equal(checks.length, 1)
})

function moveSlider(s, distance) {
    if (s.type.value === 'POW') {
        const hit = s.powHit.value.listeners
        hit.touchstart(point(20))
        hit.touchmove(point(20 + distance))
        hit.touchend(point(20 + distance))
        return
    }
    s.onDragStart(point(20))
    s.onDragMove(point(20 + distance))
    s.onDragEnd(point(20 + distance))
}

function clickWords(s, points) {
    for (const [clientX, clientY] of points) {
        s.onMaskTap({ changedTouches: [{ clientX, clientY }], stopPropagation() {} })
    }
}

const words = [[214, 101], [57, 116], [108, 53], [169, 140]]
const distances = { SLIDER: 168, CONCAT: 96, ROTATE: 62, POW: 258 }

for (const { value: type, label } of topics) {
    test('离线' + label + '实际操作成功，不请求服务器、不启动求解、不发业务凭证', async t => {
        let passed = 0
        const { state: s, events } = await dialog(t, true, () => createPreview(type, 'normal', () => passed++))
        await flush()
        assert.equal(s.type.value, type)
        if (type !== 'POW') assert.match(s.backgroundImage.value, /^\/pages\/component\/static\/captcha\//)
        if (type === 'CONCAT') assert.equal(s.concatHeight.value, 92)
        if (type === 'SLIDER') assert.equal(s.pieceWidth.value, 40)
        if (type === 'ROTATE') assert.equal(s.pieceWidth.value, 180)
        if (type === 'WORD_IMAGE_CLICK') {
            clickWords(s, words.slice(0, 3))
            assert.equal(s.showResult.value, false)
            clickWords(s, words.slice(3))
        } else {
            if (type === 'POW') {
                moveSlider(s, 208)
                assert.equal(s.showResult.value, false)
                assert.equal(s.unitEl.value.x, 0)
            }
            moveSlider(s, distances[type])
        }
        assert.equal(s.resultOk.value, true)
        t.mock.timers.tick(1000)
        assert.equal(s.visible.value, false)
        assert.equal(passed, 1)
        assert.deepEqual([draws, checks, jobs, events], [[], [], [], []])
    })
}

test('离线错位、点错顺序均失败，首次失败只影响本轮第一次提交', async t => {
    for (const type of ['SLIDER', 'CONCAT', 'ROTATE']) {
        const preview = createPreview(type, 'normal', () => {})
        assert.equal(preview.check([{ x: 0, type: 'up' }]), false)
        assert.equal(preview.check([{ x: distances[type] + 3, type: 'up' }]), true)
    }
    const click = createPreview('WORD_IMAGE_CLICK', 'normal', () => {})
    assert.equal(click.check(words.map(([x, y]) => ({ x, y })).reverse()), false)
    let passed = 0
    const { state: s, events } = await dialog(t, true, () => createPreview('SLIDER', 'fail', () => passed++))
    await flush()
    const first = s.captchaId.value
    moveSlider(s, 168)
    assert.match(s.resultMsg.value, /失败/)
    t.mock.timers.tick(1200)
    await flush()
    assert.notEqual(s.captchaId.value, first)
    moveSlider(s, 168)
    assert.equal(s.resultOk.value, true)
    t.mock.timers.tick(1000)
    assert.equal(passed, 1)
    s.open()
    await flush()
    moveSlider(s, 168)
    assert.equal(s.resultOk.value, false)
    s.close()
    assert.deepEqual([draws, checks, jobs, events], [[], [], [], []])
})

test('离线加载失败本地重试，慢响应可刷新或关闭，重新打开在线验证只接受在线凭证', async t => {
    let mode = 'retry'
    const make = () => mode === 'online' ? null : createPreview('SLIDER', mode, () => assert.fail('已取消'))
    const { state: s, events } = await dialog(t, true, make)
    await flush()
    assert.match(s.loadingError.value, /加载失败/)
    assert.equal(s.canRefresh.value, true)
    s.refresh()
    await flush()
    assert.equal(s.type.value, 'SLIDER')
    assert.equal(s.loadingError.value, undefined)
    s.close()
    mode = 'slow'
    s.open()
    await flush()
    moveSlider(s, 168)
    assert.equal(s.verifying.value, true)
    t.mock.timers.tick(1599)
    assert.equal(s.showResult.value, false)
    s.refresh()
    await flush()
    t.mock.timers.tick(1600)
    assert.equal(s.showResult.value, false)
    moveSlider(s, 168)
    t.mock.timers.tick(1600)
    assert.equal(s.resultOk.value, true)
    s.close()
    assert.equal(s.ctx.verifyTimer, undefined)
    assert.deepEqual([draws, checks, jobs, events], [[], [], [], []])
    mode = 'online'
    s.open()
    await draw('live')
    t.mock.timers.tick(2200)
    assert.equal(s.visible.value, true)
    moveSlider(s, 168)
    assert.equal(checks.length, 1)
    checks.shift().resolve({ code: 200, success: true, data: { id: 'receipt' } })
    await flush()
    t.mock.timers.tick(1000)
    assert.deepEqual(events, [['success', 'receipt']])
})

test('Web 鼠标移出滑块继续拖动，失去捕获即取消，触摸和指针不能重复提交', async t => {
    const { state: s } = await dialog(t, true, null, createWebDrag)
    await draw('web')
    const captures = []
    const mouse = x => ({
        pointerType: 'mouse', pointerId: 1, button: 0, clientX: x, screenX: x * 2,
        currentTarget: { setPointerCapture: id => captures.push(id) }
    })
    const touchPointer = { ...mouse(0), pointerType: 'touch' }
    s.onDragStart(touchPointer)
    s.onDragStart({ ...mouse(10), button: 2 })
    assert.equal(s.dragging.value, false)
    s.onDragStart(mouse(30))
    assert.deepEqual(captures, [1])
    s.onDragMove(mouse(140))
    s.onDragEnd(point(25))
    s.onDragEnd(touchPointer)
    assert.equal(s.unitEl.value.x, 110)
    assert.equal(checks.length, 0)
    s.onDragCancel(mouse(140))
    assert.deepEqual(s.trackArr.value, [])
    assert.equal(s.unitEl.value.x, 0)
    s.onDragStart(point(20))
    s.onDragMove(mouse(100))
    s.onDragEnd(mouse(100))
    s.onDragMove(point(75))
    s.onDragEnd(point(75))
    assert.equal(checks.length, 1)
    assert.deepEqual(checks[0].request.data.trackList.map(item => item.x), [0, 55, 55])
    s.refresh()
    await draw('web2')
    s.onDragStart(mouse(80))
    s.onDragMove(mouse(245))
    s.onDragEnd(mouse(245))
    s.onDragCancel(mouse(245))
    assert.equal(checks.length, 2)
    assert.deepEqual(checks[1].request.data.trackList.map(item => item.x), [0, 165, 165])
})

test('Web 点字只接受一次真实触摸或鼠标左键，离线关闭不向业务页发送标识', async t => {
    const { state: s, events } = await dialog(t, true, () => createPreview('WORD_IMAGE_CLICK', 'normal', () => {}), createWebDrag)
    await flush()
    const mouse = { pointerType: 'mouse', clientX: 10, clientY: 20, stopPropagation() {}, button: 0 }
    s.onMaskTap({ ...mouse, pointerType: 'touch' })
    s.onMaskTap({ ...mouse, button: 2 })
    assert.equal(s.trackArr.value.length, 0)
    s.onMaskTap(mouse)
    clickWords(s, [[25, 40]])
    assert.deepEqual(s.trackArr.value.map(({ x, y }) => [x, y]), [[10, 20], [25, 40]])
    s.close(s.captchaId.value)
    assert.deepEqual(events, [])
})
