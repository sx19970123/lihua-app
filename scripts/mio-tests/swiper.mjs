import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { h, nextTick, reactive, shallowRef } from 'vue'
import { Provider } from './config-fixture.mjs'
import { mountMotionView, view } from './motion-view.mjs'
import { mioSource } from './runtime.mjs'
import { swiperView, measureTrack, finger, swipe } from './swiper-view.mjs'
import { nativeSwiper } from './swiper-native.mjs'

const { indicatorLayout, markIndex } = await import(mioSource('components/mio-swiper/core/indicator-layout.ts'))
const { geometry } = await import(mioSource('components/mio-swiper/core/effects.ts'))
const { MIO_SWIPER_DURATION_MS, pageRange, pageWindow, pageProgress, neighbor, snapStep } =
    await import(mioSource('components/mio-swiper/core/window.ts'))

async function example(t, input = {}, options = {}) {
    const events = [], configs = []
    const props = reactive({ height: 160, ...input })
    const handle = shallowRef()
    const hooks = {}
    const ui = await mountMotionView(t, async (_, engine) => {
        const Component = await swiperView(settings => {
            const fx = (options.engine ?? engine)(settings)
            const scene = fx.scene
            fx.scene = (build, config) => {
                configs.push(config)
                return scene(build, config)
            }
            return fx
        }, { onPageHide: fn => { hooks.hide = fn }, onPageShow: fn => { hooks.show = fn } })
        const Layer = await view('mio-swiper-layer/mio-swiper-layer')
        const slots = {
            default(scope) {
                const { index, active, position } = scope
                return h('item', { class: 'item-' + index, active, position }, options.child?.(scope, Layer))
            },
            empty: () => h('empty'),
            overlay: ({ index, count }) => h('overlay', { index, count }),
            ...options.slots
        }
        function render() {
            if (options.mounted?.value === false) return null
            return h(Component, {
                ref: handle, ...props,
                'onUpdate:modelValue': i => {
                    events.push(['update', i])
                    if (options.controlled) props.modelValue = i
                },
                onChange: i => events.push(['change', i]),
                onDragStart: i => events.push(['start', i]),
                onDragEnd: end => {
                    events.push(['end', end])
                    options.onEnd?.(handle.value)
                },
                onSettled: i => events.push(['settled', i]),
                ...(options.progress ? { onProgress: i => events.push(['progress', i]) } : {})
            }, slots)
        }
        return { render: () => options.config ? h(Provider, { config: options.config }, render) : render() }
    })
    await flush()
    const track = ui.find('mio-swiper-track')
    const page = index => ui.find('item-' + index)?.parent.parent
    return { ...ui, ...hooks, events, configs, props, api: handle.value, track, page, swipe: (...args) => swipe(track, ...args) }
}

test('轮播空集只挂载 empty，单页和长区间都限制节点数，不访问非法页', async t => {
    const { find, props, api, events, swipe } = await example(t, { count: 0, indicator: 'dots', autoplay: true })
    assert.ok(find('empty'))
    assert.equal(find('overlay'), null)
    assert.equal(find('item-0'), null)
    api.next()
    api.goTo(999)
    props.count = 1
    await flush()
    assert.equal(find('empty'), null)
    assert.equal(find('item-0').active, true)
    assert.equal(find('mio-swiper-dot'), null)
    swipe(-200)
    assert.deepEqual(events, [])
    props.count = 200000
    await flush()
    api.goTo(1234, false)
    await flush()
    assert.equal(find('item-1234').active, true)
    assert.equal(find('overlay').index, 1234)
    assert.equal(find('mio-swiper-pages').children.filter(n => n.class).length, 3)
    assert.equal(find('mio-swiper-strip').children.filter(n => n.class).length, 9)
    assert.ok(find('mio-swiper-small'))
    props.count = 3
    await flush()
    assert.equal(find('item-2').active, true)
    assert.ok(find('mio-swiper-dot'))
    props.count = 0
    await flush()
    assert.ok(find('empty'))
    assert.equal(find('item-2'), null)
    assert.equal(events.at(-1)[1], 2)
})

test('轮播等量换项即使页号相同也取消旧手势和吸附，迟到的松手不再翻页', async t => {
    const { props, events, track, page, advance, frames } = await example(t,
        { count: 7, modelValue: 3, pageGap: 12, resetKey: 0 }, { progress: true })
    track.onTouchstart(finger(260))
    track.onTouchmove(finger(125))
    await flush()
    assert.match(page(3).style.transform, /translate\(-135px/)
    props.resetKey = 1
    await flush()
    assert.match(page(3).style.transform, /translate\(0px, 0px/)
    assert.deepEqual(events.filter(([key]) => key !== 'progress'), [
        ['start', 3], ['end', { index: 3, cancelled: true }], ['settled', 3]
    ])
    assert.deepEqual(events.at(-2), ['progress', 3])
    events.length = 0
    track.onTouchmove(finger(10))
    track.onTouchend(finger(10, 20, 0, true))
    await advance(500)
    assert.deepEqual(events, [])
    props.modelValue = 6
    await flush()
    await advance(60)
    assert.ok(frames.size > 0)
    Object.assign(props, { modelValue: 1, resetKey: 'new' })
    await flush()
    await advance(500)
    assert.equal(frames.size, 0)
    assert.match(page(1).style.transform, /translate\(0px, 0px/)
    assert.deepEqual(events.filter(([key]) => key !== 'progress'), [['settled', 1]])
})

test('轮播静止时等量换项重新开始计时，同一个 resetKey 不推迟播放', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { props, events } = await example(t, { count: 3, autoplay: true, interval: 100, resetKey: 'a' })
    t.mock.timers.tick(80)
    props.resetKey = 'b'
    await flush()
    t.mock.timers.tick(90)
    assert.deepEqual(events, [])
    props.resetKey = 'b'
    await flush()
    t.mock.timers.tick(10)
    assert.deepEqual(events, [['update', 1], ['change', 1]])
})

test('轮播缺省和无效时长均为 260ms，0 立即落位，外部定位不回发', async t => {
    const { props, find, advance, frames, events } = await example(t, { max: 2, modelValue: 0 })
    assert.equal(MIO_SWIPER_DURATION_MS, 260)
    for (const duration of [undefined, 320, Infinity, 0]) {
        const target = 1 - props.modelValue
        props.duration = duration
        props.modelValue = target
        await flush()
        const actual = Number.isFinite(duration) ? duration : 260
        if (actual) {
            await advance(actual - 1)
            assert.ok(frames.size)
            await advance(1)
        }
        assert.equal(frames.size, 0)
        assert.deepEqual(events.splice(0), [['settled', target]])
        assert.equal(find('item-' + target).active, true)
    }
})

test('轮播拖动只提交一次，拒绝回位、外部跨页、禁用再启用、迟到触点不会写错页', async t => {
    const { props, events, track, swipe, advance, find, frames } = await example(t, { min: 1, max: 50, modelValue: 7 })
    swipe(-160)
    track.onTouchend(finger(20, 20, 0, true))
    await flush()
    assert.deepEqual(events, [['start', 7], ['end', { index: 7, cancelled: false }], ['update', 8], ['change', 8]])
    await advance(260)
    assert.deepEqual(events.at(-1), ['settled', 7])
    track.onTouchstart(finger(180))
    track.onTouchmove(finger(110))
    props.modelValue = 45
    await flush()
    track.onTouchend(finger(0, 20, 0, true))
    await advance(260)
    assert.deepEqual(events.slice(-2), [['end', { index: 7, cancelled: true }], ['settled', 45]])
    track.onTouchstart(finger(180))
    track.onTouchmove(finger(50))
    props.swipeable = false
    await flush()
    assert.equal(frames.size, 0)
    assert.equal(swipe(-180), undefined)
    props.swipeable = true
    await flush()
    track.onTouchend(finger(5, 20, 0, true))
    props.max = 10
    await flush()
    assert.equal(find('item-10').active, true)
    assert.deepEqual(events.filter(([name]) => name === 'update'), [['update', 8]])
})

for (const native of [false, true]) {
    for (const source of ['画面', '指示器']) {
        test((native ? '原生' : '脚本') + source + '拖动结束回调里立即跳页，旧手势和接管命令都不能再次落稳', async t => {
            for (const stop of ['cancel', 'next', 'end']) {
                const driver = native ? await nativeSwiper() : null
                const ui = await example(t, { count: 6, indicator: 'dots' }, { ...driver, onEnd: api => api.goTo(3, false) })
                const area = source === '画面' ? ui.track : ui.find('mio-swiper-dock')
                const x = source === '画面' ? 36 : 145
                const touch = (type, at) => driver ? driver.touch(area, type, at)
                    : area['onTouch' + type](finger(at, 20, 0, type === 'end' || type === 'cancel'))
                touch('start', 120)
                touch('move', x)
                await flush()
                if (stop === 'next') {
                    ui.api.next()
                    await flush()
                }
                touch(stop === 'cancel' ? 'cancel' : 'end', x)
                await (driver ?? ui).advance(500)
                assert.deepEqual(ui.events, [
                    ['start', 0], ['end', { index: 0, cancelled: stop !== 'end' }],
                    ['update', 3], ['change', 3], ['settled', 3]
                ], stop)
                assert.equal(ui.find('overlay').index, 3)
                assert.equal(ui.frames.size, 0)
                assert.equal(driver?.displays.size ?? 0, 0)
            }
        })
    }
}

test('轮播连续位置按 min 归零，反向拖回和取消都落稳，过期动画不再通知', async t => {
    const { events, track, advance, swipe, api, frames } = await example(t, { min: -4, max: 4, modelValue: -2 },
        { progress: true, controlled: true })
    track.onTouchstart(finger(180))
    track.onTouchmove(finger(30))
    assert.deepEqual(events.at(-1), ['progress', 2.5])
    track.onTouchmove(finger(210))
    assert.deepEqual(events.at(-1), ['progress', 1.9])
    track.onTouchcancel(finger(210, 20, 0, true))
    await advance(260)
    assert.deepEqual(events.slice(-2), [['progress', 2], ['settled', -2]])
    assert.deepEqual(events[3], ['end', { index: -2, cancelled: true }])
    events.length = 0
    swipe(-120)
    await flush()
    await advance(40)
    assert.ok(events.at(-1)[1] > 2.4 && events.at(-1)[1] < 3)
    api.goTo(4)
    await flush()
    await advance(260)
    assert.equal(frames.size, 0)
    assert.deepEqual(events.filter(([name]) => name === 'settled'), [['settled', 4]])
    assert.deepEqual(events.at(-2), ['progress', 8])
})

test('两页循环任一方向均只挂载两个页面，反向过缝无重复页，方法遵循边界', async t => {
    const { events, page, find, api, advance, swipe, props } = await example(t, { count: 2, circular: true }, { progress: true })
    assert.equal(find('mio-swiper-pages').children.filter(n => n.class).length, 2)
    const first = page(0)
    swipe(150)
    assert.match(page(1).style.transform, /translate\(-150px/)
    assert.ok(events.some(([key, value]) => key === 'progress' && value === .5))
    await advance(260)
    assert.equal(find('item-1').active, true)
    api.next()
    await advance(260)
    assert.equal(page(0), first)
    assert.equal(find('item-0').active, true)
    props.circular = false
    await flush()
    events.length = 0
    api.prev()
    api.goTo(-4)
    assert.deepEqual(events, [])
    api.goTo(50, false)
    await flush()
    assert.equal(find('item-1').active, true)
    assert.deepEqual(events.slice(-2), [['progress', 1], ['settled', 1]])
})

test('轮播预载窗口跨首尾保留页位，连续坐标在真实序号间插值，短甩和停留分开判断', () => {
    const range = pageRange({ min: 3, max: 6, circular: true })
    let frame = pageWindow(3, range)
    assert.equal(pageProgress(frame, range, -.5), 1.5)
    for (const step of [-1, 1]) for (let i = 0; i < 15; i++) {
        const index = neighbor(range, frame.index, step)
        const next = pageWindow(index, range, frame)
        assert.equal(next.current, frame.pages.indexOf(index))
        assert.equal(next.pages[frame.current], frame.index)
        assert.equal(new Set(next.pages).size, 3)
        frame = next
    }
    assert.equal(snapStep(.12, .8, 10, -36), 1)
    assert.equal(snapStep(.12, .8, 130, -36), 0)
    assert.equal(snapStep(.6, -.9, 0, -180), 0)
    assert.equal(snapStep(-.5, 0, 400, 150), -1)
})

test('斜切矩形能覆盖长横幅和纵向窄栏，居中的底页不裁掉边缘', () => {
    for (const [width, height] of [[390, 810], [1280, 80], [80, 1280]]) {
        for (const vertical of [true, false]) {
            const box = geometry({ width, height }, vertical, 'wipe', false)
            assert.ok(box.extraX >= 0 && box.extraY >= 0)
            assert.ok(width + 2 * box.extraX >= width * box.cos + height * Math.abs(box.sin))
            assert.ok(height + 2 * box.extraY >= height * box.cos + width * Math.abs(box.sin))
        }
    }
})

test('缩窄窗口中断拖动，指示器按实际宽度收起，重复量测不重建场景', async t => {
    const { props, track, api, configs, events, page, find } = await example(t, { count: 12, indicator: 'line' })
    const scenes = configs.length
    api.refresh()
    await flush()
    assert.equal(configs.length, scenes)
    assert.ok(find('mio-swiper-marks'))
    track.onTouchstart(finger(190))
    track.onTouchmove(finger(42))
    await measureTrack(track, 210)
    api.refresh()
    await flush()
    track.onTouchend(finger(0, 20, 0, true))
    assert.deepEqual(events, [['start', 0], ['end', { index: 0, cancelled: true }], ['settled', 0]])
    assert.equal(find('mio-swiper-strip').children.filter(n => n.class).length, 9)
    assert.match(page(1).style.transform, /translate\(210px/)
    await measureTrack(track, 120)
    api.refresh()
    await flush()
    assert.ok(find('mio-swiper-number'))
    assert.equal(find('mio-swiper-dot'), null)
    props.indicator = 'dots'
    await flush()
    assert.ok(find('mio-swiper-dot'))
})

test('同一轮受控连点、在途外部改值只让最新请求落稳，隐藏后释放帧', async t => {
    const { props, api, find, events, frames, hide, show, advance } =
        await example(t, { count: 8, circular: true, modelValue: 0 }, { controlled: true, progress: true })
    api.next()
    api.next()
    api.prev()
    await flush()
    await advance(80)
    assert.ok(frames.size)
    props.modelValue = 6
    await flush()
    await advance(40)
    api.goTo(2)
    await flush()
    await advance(260)
    assert.equal(find('item-2').active, true)
    assert.deepEqual(events.filter(([k]) => k === 'update').map(([, n]) => n), [1, 2, 1, 2])
    assert.deepEqual(events.filter(([k]) => k === 'settled'), [['settled', 2]])
    api.next()
    await flush()
    await advance(60)
    hide()
    await flush()
    assert.equal(frames.size, 0)
    assert.deepEqual(events.slice(-2), [['progress', 3], ['settled', 3]])
    show()
    await advance(400)
    assert.equal(find('item-3').active, true)
    assert.deepEqual(events.filter(([k]) => k === 'settled'), [['settled', 2], ['settled', 3]])
})

test('关闭手势仍可按住暂停自动播放，卸载后不残留动画帧和播放任务', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const mounted = shallowRef(true)
    const { track, frames, events, advance } =
        await example(t, { count: 3, swipeable: false, autoplay: true, interval: 100 }, { mounted })
    track.onTouchstart(finger(50))
    t.mock.timers.tick(160)
    assert.deepEqual(events, [])
    track.onTouchend(finger(50, 20, 0, true))
    t.mock.timers.tick(100)
    await flush()
    assert.ok(frames.size)
    mounted.value = false
    await flush()
    assert.equal(frames.size, 0)
    await advance(500)
    t.mock.timers.tick(500)
    assert.deepEqual(events, [['update', 1], ['change', 1]])
})

test('画面可滑动时切换自动播放复用同一组触摸监听，离页才解绑', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { track, props, hide, show } = await example(t, { count: 3 })
    const add = t.mock.method(track, 'addEventListener')
    const remove = t.mock.method(track, 'removeEventListener')
    for (let i = 0; i < 10; i++) {
        props.autoplay = !props.autoplay
        await flush()
    }
    assert.equal(add.mock.callCount(), 0)
    assert.equal(remove.mock.callCount(), 0)
    hide()
    await flush()
    assert.equal(remove.mock.callCount(), 4)
    show()
    await flush()
    assert.equal(add.mock.callCount(), 4)
})

test('仅按住暂停时关闭自动播放，收完末次触摸才解绑，重新开启能继续播放', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { track, props, events } = await example(t, { count: 3, swipeable: false, autoplay: true, interval: 100 })
    track.onTouchstart(finger(120))
    props.autoplay = false
    await flush()
    assert.equal(typeof track.onTouchend, 'function')
    track.onTouchend(finger(120, 20, 0, true))
    await flush()
    assert.equal(track.onTouchstart, undefined)
    props.autoplay = true
    await flush()
    t.mock.timers.tick(99)
    assert.deepEqual(events, [])
    t.mock.timers.tick(1)
    assert.deepEqual(events, [['update', 1], ['change', 1]])
})

test('主轴锁定让行纵滚，副指结束不接管，垂直方向按高度拖动', async t => {
    const { events, track, props, swipe, page, advance } = await example(t, { count: 3 })
    assert.equal(swipe(-30, 42), undefined)
    assert.deepEqual(events, [])
    track.onTouchstart(finger(200, 20, -1))
    const second = finger(5, 20, 2)
    second.touches.push(...finger(200, 20, -1).touches)
    track.onTouchstart(second)
    track.onTouchmove(finger(60, 20, -1))
    track.onTouchend({ ...second, touches: [second.touches[1]] })
    assert.deepEqual(events, [['start', 0]])
    track.onTouchend(finger(60, 20, -1, true))
    await advance(260)
    props.vertical = true
    await flush()
    track.onTouchstart(finger(100, 100))
    track.onTouchmove(finger(100, 20))
    assert.match(page(1).style.transform, /translate\(0px, -80px\)/)
    track.onTouchend(finger(100, 20, 0, true))
    await advance(260)
    assert.deepEqual(events.at(-1), ['settled', 2])
})

test('嵌套在普通布局里的图层自动登记，半屏时校验倍率补偿、缩放、透明度和重用', async t => {
    const config = reactive({ motion: 'full', swiper: { frameRate: 'system', platform: { 'app-ios': { frameRate: 'maximum' } } } })
    const { track, page, find, advance, props, configs } = await example(t, { count: 4, circular: true },
        { config, child: ({ index }, Layer) => h('inner', null, [
            h(Layer, { factor: .35, scale: [1, 1.08], opacity: [1, 0] }, () => h('art-' + index))
        ]) })
    const art = i => find('art-' + i).parent
    assert.equal(configs.at(-1).frameRate, 'maximum')
    const initial = configs.length
    track.onTouchstart(finger(200))
    for (let x = 199; x >= 50; x--) track.onTouchmove(finger(x))
    assert.match(page(0).style.transform, /translate\(-150px/)
    assert.match(art(0).style.transform, /translate\(97.5px.*scale\(1.04, 1.04\)/)
    assert.equal(art(0).style.opacity, '0.5')
    assert.match(art(1).style.transform, /translate\(-97.5px/)
    assert.equal(configs.length, initial)
    track.onTouchend(finger(50, 20, 0, true))
    await flush()
    await advance(260)
    assert.equal(art(1).style.opacity, '1')
    assert.equal(art(2).style.opacity, '0')
    config.motion = 'essential'
    await flush()
    assert.equal(art(2).style.opacity, '1')
    assert.match(art(2).style.transform, /translate\(0px.*scale\(1, 1\)/)
    props.motion = 'full'
    props.frameRate = 'system'
    await flush()
    assert.equal(art(2).style.opacity, '0')
    assert.equal(configs.at(-1).frameRate, 'system')
    delete props.motion
    await flush()
    assert.equal(art(2).style.opacity, '1')
})

test('同一批节点在叠化、斜切、叠卡、平移间接续，前景错开且旧变换复位', async t => {
    const { track, page, find, props, advance } = await example(t, { count: 3, effect: 'fade' }, {
        child: ({ index }, Layer) => h(Layer, { opacity: [1, 0] }, () => h('label-' + index))
    })
    const start = () => {
        track.onTouchstart(finger(180))
        track.onTouchmove(finger(30))
    }
    const cancel = async () => {
        track.onTouchcancel(finger(30, 20, 0, true))
        await advance(260)
    }
    const next = page(1)
    start()
    assert.equal(next.style.opacity, '0.5')
    assert.equal(find('label-0').parent.style.opacity, '0')
    assert.equal(find('label-1').parent.style.opacity, '0')
    await cancel()
    props.effect = 'wipe'
    await flush()
    start()
    const outer = Number(next.style.transform.match(/rotate\(([-.\d]+)deg/)[1])
    const inner = Number(find('item-1').parent.style.transform.match(/rotate\(([-.\d]+)deg/)[1])
    assert.ok(outer > 0 && outer === -inner)
    assert.equal(next.style.opacity, '1')
    await cancel()
    props.effect = 'stack'
    await flush()
    start()
    assert.match(page(0).style.transform, /scale\(0.92, 0.92\)/)
    assert.match(next.style.transform, /rotate\(1.75deg/)
    assert.match(find('item-1').parent.style.transform, /rotate\(0deg/)
    await cancel()
    props.effect = 'slide'
    await flush()
    assert.equal(page(1), next)
    assert.equal(next.style.transform, 'translate(300px, 0px) rotate(0deg) scale(1, 1)')
    assert.equal(page(0).style.opacity, '1')
})

test('自定义指示器覆盖内置样式，旧吸附中途重抓，回到原页只上报最终结果', async t => {
    const { track, swipe, find, advance, events, page } = await example(t,
        { min: 1, max: 8, indicator: 'line' }, { slots: { indicator: scope => h('custom', scope) } })
    assert.equal(find('custom').current, 1)
    assert.equal(find('mio-swiper-marks'), null)
    find('custom').goTo(3, false)
    await flush()
    assert.equal(find('custom').index, 3)
    events.length = 0
    swipe(-110)
    await advance(38)
    const x = el => Number(el.style.transform.match(/translate\(([-.\d]+)px/)[1])
    const old = x(page(4))
    track.onTouchstart(finger(0))
    track.onTouchmove(finger(15))
    await flush()
    assert.ok(Math.abs(x(page(4)) - old - 15) < .01)
    track.onTouchmove(finger(245))
    track.onTouchend(finger(245, 20, 0, true))
    await advance(260)
    assert.equal(find('custom').index, 3)
    assert.deepEqual(events.filter(([key]) => key === 'settled'), [['settled', 3]])
})

test('自动播放从落稳后计时，按住、隐藏、手动暂停均停表，到边界停止，不依赖手势开关', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { track, props, hide, show, advance, events, find } = await example(t, { count: 3, autoplay: true, interval: 100 })
    const tick = async ms => { t.mock.timers.tick(ms); await flush() }
    await tick(99)
    track.onTouchstart(finger(100))
    await tick(200)
    assert.deepEqual(events, [])
    track.onTouchend(finger(100, 20, 0, true))
    await tick(100)
    assert.deepEqual(events, [['update', 1], ['change', 1]])
    await tick(500)
    assert.equal(events.length, 2)
    await advance(260)
    assert.equal(find('item-1').active, true)
    hide()
    await tick(200)
    show()
    await tick(80)
    props.paused = true
    await flush()
    await tick(200)
    assert.equal(events.length, 3)
    Object.assign(props, { paused: false, swipeable: false })
    await flush()
    await tick(99)
    assert.equal(events.length, 3)
    await tick(1)
    await advance(260)
    assert.deepEqual(events.at(-1), ['settled', 2])
    await tick(1000)
    assert.equal(events.length, 6)
})

test('原生跟手时 150 次移动只跨桥通知一次主轴锁定，松手无跳帧且吸附结束释放时钟', async t => {
    const driver = await nativeSwiper()
    const { track, page, events, find } = await example(t, { count: 5 }, driver)
    const { touch, calls, advance, displays } = driver
    calls.length = 0
    touch(track, 'start', 240)
    for (let x = 239; x >= 90; x--) touch(track, 'move', x)
    assert.deepEqual(calls, ['hold', 'start'])
    assert.deepEqual(events, [['start', 0]])
    assert.match(page(0).style.transform, /translate\(-150px/)
    assert.match(page(1).style.transform, /translate\(150px/)
    touch(track, 'end', 90)
    assert.match(page(0).style.transform, /translate\(-150px/)
    await advance(300)
    assert.equal(find('item-1').active, true)
    assert.deepEqual(events.at(-1), ['settled', 1])
    assert.equal(displays.size, 0)
})

test('原生月份轮播给 Tabs 发送从零开始的进度，反向、取消、松手与父级定位均只落稳一次', async t => {
    const driver = await nativeSwiper()
    const { track, events, props, page } = await example(t, { min: 1, max: 12, modelValue: 6 },
        { ...driver, controlled: true, progress: true })
    const { touch, advance } = driver
    touch(track, 'start', 180)
    touch(track, 'move', 30)
    assert.deepEqual(events.at(-1), ['progress', 5.5])
    touch(track, 'move', 210)
    assert.deepEqual(events.at(-1), ['progress', 4.9])
    touch(track, 'cancel', 210)
    await advance(300)
    assert.deepEqual(events.slice(-2), [['progress', 5], ['settled', 6]])
    assert.deepEqual(events.filter(([key]) => key === 'end'), [['end', { index: 6, cancelled: true }]])
    events.length = 0
    touch(track, 'start', 210)
    touch(track, 'move', 90)
    touch(track, 'end', 90)
    assert.match(page(6).style.transform, /translate\(-120px/)
    await advance(45)
    assert.equal(props.modelValue, 7)
    const [key, progress] = events.at(-1)
    assert.equal(key, 'progress')
    assert.ok(progress > 5.4 && progress < 6)
    await advance(300)
    assert.deepEqual(events.slice(-2), [['progress', 6], ['settled', 7]])
    touch(track, 'start', 180)
    touch(track, 'move', 120)
    assert.deepEqual(events.at(-1), ['progress', 6.2])
    props.modelValue = 12
    await advance(300)
    assert.deepEqual(events.slice(-2), [['progress', 11], ['settled', 12]])
    assert.deepEqual(events.filter(([key]) => key === 'update'), [['update', 7]])
})

test('原生首指在纵向滚动、分页边界、方向切换和隐藏后不误翻；两页循环可以反向过缝', async t => {
    const driver = await nativeSwiper()
    const { track, events, props, page, hide, show } = await example(t, { count: 2, bounce: false }, driver)
    const { touch, advance, calls, displays } = driver
    calls.length = 0
    touch(track, 'start', 140)
    touch(track, 'move', 144, 23)
    touch(track, 'move', 150, 50)
    touch(track, 'end', 180, 50)
    assert.deepEqual(calls, ['hold', 'yield'])
    assert.deepEqual(events, [])
    touch(track, 'start', 140)
    touch(track, 'move', 270)
    assert.match(page(0).style.transform, /translate\(0px, 0px/)
    touch(track, 'end', 270)
    await advance(300)
    assert.ok(!events.some(([key]) => key === 'update'))
    props.circular = true
    await flush()
    touch(track, 'start', 140)
    touch(track, 'move', 290)
    assert.match(page(1).style.transform, /translate\(-150px/)
    touch(track, 'end', 290)
    await advance(300)
    assert.deepEqual(events.at(-1), ['settled', 1])
    props.vertical = true
    await flush()
    touch(track, 'start', 100, 110)
    touch(track, 'move', 100, 30)
    assert.match(page(1).style.transform, /translate\(0px, -80px/)
    hide()
    await flush()
    assert.equal(track.onTouchstart, undefined)
    assert.deepEqual(events.slice(-2), [['end', { index: 1, cancelled: true }], ['settled', 1]])
    show()
    await flush()
    touch(track, 'start', 100, 110)
    touch(track, 'move', 100, 30)
    touch(track, 'end', 100, 30)
    await advance(300)
    assert.deepEqual(events.at(-1), ['settled', 0])
    props.swipeable = false
    await flush()
    assert.equal(track.onTouchstart, undefined)
    assert.equal(displays.size, 0)
})

for (const reason of ['legacy', 'rejectScene']) {
    test('旧基座或场景不支持原生跟手时，脚本接管拖动并继续使用原生吸附 ' + reason, async t => {
        const driver = await nativeSwiper({ [reason]: true })
        const { swipe, page, events } = await example(t, { count: 3 }, driver)
        assert.equal(swipe(-150), true)
        assert.match(page(0).style.transform, /translate\(-150px/)
        await driver.advance(300)
        assert.deepEqual(events.filter(([key]) => key === 'start'), [['start', 0]])
        assert.deepEqual(events.at(-1), ['settled', 1])
        assert.ok(!driver.calls.includes('hold'))
        assert.equal(driver.drivers.length, 1)
    })
}

test('原生吸附途中可以点按、让位，再从呈现位置反向重抓，复用同一触点来源', async t => {
    const driver = await nativeSwiper()
    const { track, page, events } = await example(t, { min: 1, max: 12, modelValue: 3 },
        { ...driver, controlled: true, progress: true })
    const { touch, advance, plans } = driver
    const x = () => Number(page(4).style.transform.match(/translate\(([-.\d]+)px/)[1])
    touch(track, 'start', 200)
    touch(track, 'move', 90)
    touch(track, 'end', 90)
    await advance(20)
    const first = x()
    touch(track, 'start', 100)
    touch(track, 'move', 102, 50)
    touch(track, 'end', 102, 50)
    await advance(20)
    const second = x()
    assert.ok(second < first && second > 0)
    touch(track, 'start', 35)
    touch(track, 'move', 50)
    await flush()
    assert.ok(Math.abs(x() - second - 15) < .01, x() + ' != ' + (second + 15))
    await advance(120)
    assert.ok(Math.abs(x() - second - 15) < .01)
    touch(track, 'move', 270)
    touch(track, 'end', 270)
    await advance(300)
    assert.deepEqual(events.filter(([key]) => key === 'update'), [['update', 4], ['update', 3]])
    assert.deepEqual(events.filter(([key]) => key === 'settled'), [['settled', 3]])
    assert.equal(new Set(plans.map(plan => plan.follow.id)).size, 1)
})

test('原生受控拒绝后从零起步；短甩、停留和反向收手与脚本判定一致', async t => {
    const driver = await nativeSwiper()
    const { track, page, events } = await example(t, { count: 5, modelValue: 1 }, driver)
    const { touch, advance } = driver
    async function drag(x, delay) {
        touch(track, 'start', 150)
        touch(track, 'move', 125)
        touch(track, 'end', x, 20, delay)
        await advance(300)
        assert.match(page(1).style.transform, /translate\(0px, 0px/)
        assert.deepEqual(events.at(-1), ['settled', 1])
    }
    await drag(125, 130)
    await drag(140, 12)
    assert.ok(!events.some(([key]) => key === 'update'))
    await drag(128, 12)
    assert.deepEqual(events.filter(([key]) => key === 'update'), [['update', 2]])
})

test('原生视差图层共享一次拖动；来源失效只取消一次，下一次触摸由兼容路径接手', async t => {
    const driver = await nativeSwiper()
    const { track, page, find, events, swipe } = await example(t, { count: 4 }, { ...driver,
        child: ({ index }, Layer) =>
            h(Layer, { factor: .35, scale: [1, 1.08], opacity: [1, 0] }, () => h('art-' + index))
    })
    const { touch, calls, unavailable, advance } = driver
    calls.length = 0
    touch(track, 'start', 240)
    touch(track, 'move', 90)
    assert.match(page(0).style.transform, /translate\(-150px/)
    assert.match(find('art-0').parent.style.transform, /translate\(97.5px/)
    assert.equal(find('art-0').parent.style.opacity, '0.5')
    assert.deepEqual(calls, ['hold', 'start'])
    unavailable()
    await flush()
    unavailable()
    assert.deepEqual(events, [['start', 0], ['end', { index: 0, cancelled: true }], ['settled', 0]])
    assert.match(page(0).style.transform, /translate\(0px, 0px/)
    assert.equal(swipe(-140), true)
    await advance(300)
    assert.deepEqual(events.at(-1), ['settled', 1])
    assert.equal(driver.drivers.length, 1)
})

function translate(node, direction = 0) {
    const match = node?.style.transform?.match(/translate\(([-.\de]+)px, ([-.\de]+)px/)
    assert.ok(match, node?.style.transform)
    return Number(match[1 + direction])
}

test('指示器按四边实际长度切换全量、七格、五格和数字，长区间保持有界', () => {
    for (const side of ['top', 'bottom', 'left', 'right']) {
        const vertical = ['left', 'right'].includes(side)
        const rail = (n, size, type = 'line') => indicatorLayout(vertical ? 370 : size, vertical ? size : 370, n, type, side)
        assert.equal(rail(12, 296).cells, 12)
        assert.equal(rail(12, 210).cells, 7)
        assert.equal(rail(12, 144).cells, 5)
        assert.equal(rail(12, 104).cells, 0)
        assert.equal(rail(12, 144, 'dots').cells, 7)
        assert.equal(rail(12, 395, 'number').cells, 0)
        const large = rail(200000, 390)
        assert.equal(large.vertical, vertical)
        assert.equal(large.cells, 7)
        assert.deepEqual([0, 4, 55, 199999].map(i => markIndex(large, i)), [0, 3, 3, 6])
        for (const size of [142, 164, 296, 360]) {
            const { span, pressGrowth, pullLimit } = rail(12, size)
            assert.ok(pullLimit > 0 && (span / 2 + pullLimit) * (1 + pressGrowth) <= size / 2 + 1e-6)
        }
    }
})

test('原生首尾牵引随距离衰减，退出不提交，不污染 Tabs，回弹中可反抓，关闭后复原', async t => {
    const driver = await nativeSwiper()
    const { touch, advance, plans } = driver
    const { props, track, page, events } = await example(t, { min: 1, max: 12, modelValue: 1, pageGap: 12 },
        { ...driver, controlled: true, progress: true })
    const count = plans.length
    touch(track, 'start', 70)
    const values = []
    for (const x of [110, 150, 230]) {
        touch(track, 'move', x)
        values.push(translate(page(1)))
    }
    assert.ok(values[0] > 0 && values[2] < 72 && values[2] > values[1])
    assert.ok(values[1] - values[0] < values[0])
    assert.equal(translate(page(2)), 312)
    touch(track, 'end', 230, 20, 120)
    assert.equal(translate(page(1)), values[2])
    await advance(76)
    const partial = translate(page(1))
    assert.ok(partial > 0 && partial < values[2])
    touch(track, 'start', 145)
    touch(track, 'move', 158)
    assert.ok(translate(page(1)) > partial && translate(page(1)) - partial < 6)
    touch(track, 'cancel', 158)
    await advance(270)
    assert.equal(translate(page(1)), 0)
    assert.ok(events.filter(([k]) => k === 'progress').every(([, p]) => p === 0))
    props.modelValue = 12
    await advance(275)
    assert.equal(plans.length, count)
    events.length = 0
    touch(track, 'start', 260)
    touch(track, 'move', 120)
    assert.ok(translate(page(12)) < 0)
    touch(track, 'end', 120)
    await advance(275)
    assert.equal(translate(page(12)), 0)
    assert.ok(events.every(([k, p]) => k !== 'update' && k !== 'change' && (k !== 'progress' || p === 11)))
    props.bounce = false
    await flush()
    touch(track, 'start', 120)
    touch(track, 'move', 60)
    assert.equal(translate(page(12)), 0)
    touch(track, 'end', 60)
    assert.equal(driver.displays.size, 0)
})

test('视差页间距与竖向步长统一换算，脚本回弹可反向直接翻页', async t => {
    const { track, props, advance, page, find, events } = await example(t,
        { count: 3, pageGap: 12 }, { progress: true,
            child: ({ index }, Layer) => h(Layer, { factor: .5 }, () => h('layer-' + index))
        })
    track.onTouchstart(finger(200))
    track.onTouchmove(finger(300))
    assert.ok(translate(page(0)) > 0)
    assert.equal(translate(find('layer-0').parent), 0)
    track.onTouchmove(finger(44))
    assert.equal(translate(page(0)), -156)
    assert.equal(translate(page(1)), 156)
    assert.equal(translate(find('layer-0').parent), 78)
    assert.deepEqual(events.at(-1), ['progress', .5])
    track.onTouchend(finger(44, 20, 0, true))
    await advance(280)
    props.vertical = true
    await flush()
    track.onTouchstart(finger(100, 120))
    track.onTouchmove(finger(100, 34))
    assert.equal(translate(page(1), 1), -86)
    assert.equal(translate(page(2), 1), 86)
    assert.deepEqual(events.at(-1), ['progress', 1.5])
    track.onTouchcancel(finger(100, 34, 0, true))
    await advance(300)
    assert.equal(translate(page(1), 1), 0)
    for (const x of [-2, NaN, Infinity]) assert.equal(geometry({ width: 300, height: 160 }, false, 'slide', false, x).stride, 300)
})

test('平移复用同一组原生轨道，停留后松手首帧从静止加速，首尾换位后中心和相邻页正确', async t => {
    const driver = await nativeSwiper()
    const { touch, advance, plans, calls } = driver
    const { page, track, find } = await example(t, { count: 6, modelValue: 0, indicator: 'dots' },
        { ...driver, controlled: true })
    const initial = plans.length
    for (let i = 0; i < 10; i++) {
        const origin = i < 5 ? i : 10 - i, step = i < 5 ? 1 : -1
        calls.length = 0
        touch(track, 'start', 150)
        for (let p = 1; p <= 60; p++) touch(track, 'move', 150 - 2 * p * step, 20, 8)
        assert.deepEqual(calls, ['hold', 'start'])
        assert.ok(translate(find('mio-swiper-cursor')) === (origin + .4 * step) * 12)
        assert.match(find('mio-swiper-stem').style.transform, /scale\(0\.9/)
        touch(track, 'end', 150 - 120 * step, 20, 120)
        await advance(16)
        assert.ok(Math.abs(translate(page(origin)) + 120 * step) < 10)
        await advance(270)
        assert.equal(translate(page(origin + step)), 0)
        assert.equal(translate(page(origin)), -300 * step)
        assert.equal(translate(find('mio-swiper-cursor')), (origin + step) * 12)
        assert.equal(plans.length, initial)
    }
    assert.equal(driver.displays.size, 0)
})

test('原生指示器跨档预览并反向拖动，松手才提交，连续位移不重建联动', async t => {
    const driver = await nativeSwiper()
    const { touch, advance, plans, calls } = driver
    const { find, props, events, page } = await example(t, { min: 1, max: 12, indicator: 'dots', modelValue: 6 },
        { ...driver, controlled: true, progress: true })
    const dock = find('mio-swiper-dock')
    const count = plans.length
    touch(dock, 'start', 80)
    touch(dock, 'move', 128)
    await flush()
    assert.equal(props.modelValue, 6)
    assert.equal(find('overlay').index, 10)
    assert.equal(translate(page(10)), 0)
    assert.equal(translate(find('mio-swiper-guide')), 48)
    assert.deepEqual(events, [['start', 6], ['progress', 9]])
    calls.length = 0
    for (let n = 1; n <= 16; n++) touch(dock, 'move', 128 - n / 4)
    assert.deepEqual(calls, [])
    touch(dock, 'move', 44)
    await flush()
    assert.equal(find('overlay').index, 3)
    assert.equal(translate(find('mio-swiper-guide')), -36)
    touch(dock, 'end', 44)
    await advance(310)
    assert.equal(props.modelValue, 3)
    assert.equal(translate(find('mio-swiper-guide')), 0)
    assert.equal(translate(find('mio-swiper-cursor')), 24)
    assert.deepEqual(events.slice(2), [['progress', 2], ['end', { index: 6, cancelled: false }],
        ['update', 3], ['change', 3], ['settled', 3]])
    assert.equal(plans.length, count)
    assert.equal(driver.displays.size, 0)
})

function indicatorTicks(find) {
    return find('mio-swiper-strip').children.filter(n => n.class).map(cell => find('mio-swiper-dot', cell))
}

function scales(node) {
    return node.style.transform.match(/scale\(([^)]+)\)/)[1].split(', ').map(Number)
}

// 背景两端同向移动，远离手指的一端跟随受力端四分之一的距离。
function assertIndicatorTravel(node, axis, span, pressed) {
    const center = Math.abs(translate(node, axis))
    const halfGrowth = (scales(node)[axis] - pressed) * span / 2
    const follow = center - halfGrowth, lead = center + halfGrowth
    assert.ok(follow > 0 && lead > follow)
    assert.ok(Math.abs(follow - lead / 4) < .01)
}

// 合成背景、裁切窗口和刻度三层的实际比例，防止外层伸长时圆点也变成椭圆。
function assertIndicatorSpacing(find, axis, pressed) {
    const shell = scales(find('mio-swiper-marks'))
    const row = scales(find('mio-swiper-window'))
    assert.ok(shell[axis] * row[axis] > pressed)
    for (const node of [find('mio-swiper-guide'), ...indicatorTicks(find)]) {
        const tick = scales(node)
        for (const i of [0, 1]) assert.ok(Math.abs(shell[i] * row[i] * tick[i] - pressed) < .001)
    }
}

test('原生快选换页轻震，越界整体跟手并拉开圆点间距，不增加跨桥采样', async t => {
    const pulses = []
    t.mock.method(uni, 'vibrateShort', ({ type }) => pulses.push(type))
    const driver = await nativeSwiper()
    const { touch, advance, plans, calls } = driver
    const { find, props, events } = await example(t, { count: 5, modelValue: 2, indicator: 'dots', circular: true },
        { ...driver, controlled: true })
    const dock = find('mio-swiper-dock'), shell = find('mio-swiper-marks')
    const guide = find('mio-swiper-guide')
    const dots = indicatorTicks(find)
    assert.equal(dots.length, 5)
    const count = plans.length
    touch(dock, 'start', 120)
    await advance(120)
    touch(dock, 'move', 108)
    touch(dock, 'move', 96)
    assert.deepEqual(pulses, ['light', 'light'])
    assert.equal(translate(shell), 0)
    assert.deepEqual(scales(shell), [1.07, 1.07])
    assert.deepEqual(scales(guide), [1, 1])
    calls.length = 0
    for (let x = 95; x >= 5; x--) touch(dock, 'move', x)
    assert.deepEqual(calls, [])
    assert.equal(pulses.length, 2)
    const { span } = indicatorLayout(300, 160, 5, 'dots')
    assert.ok(translate(shell) < 0)
    assertIndicatorTravel(shell, 0, span, 1.07)
    assert.equal(translate(guide), -24)
    assertIndicatorSpacing(find, 0, 1.07)
    touch(dock, 'move', 108)
    assert.equal(translate(shell), 0)
    assert.deepEqual(scales(shell), [1.07, 1.07])
    for (const dot of dots) assert.deepEqual(scales(dot), [1, 1])
    assert.equal(pulses.length, 3)
    touch(dock, 'move', 216)
    const peak = translate(shell)
    assert.ok(peak > 0)
    assertIndicatorTravel(shell, 0, span, 1.07)
    assertIndicatorSpacing(find, 0, 1.07)
    touch(dock, 'end', 216)
    assert.ok(Math.abs(translate(shell) - peak) < .01)
    await advance(70)
    assert.ok(translate(shell) > 0 && translate(shell) < peak)
    touch(dock, 'start', 120)
    touch(dock, 'move', 216)
    const again = translate(shell)
    touch(dock, 'end', 216, 20, 0)
    assert.ok(Math.abs(translate(shell) - again) < .01)
    await advance(310)
    for (const node of [shell, find('mio-swiper-window'), guide, ...dots]) assert.deepEqual(scales(node), [1, 1])
    assert.equal(translate(shell), 0)
    assert.equal(props.modelValue, 4)
    assert.deepEqual(pulses, Array(4).fill('light'))
    assert.deepEqual(events.filter(([kind]) => kind === 'change'), [['change', 4]])
    assert.equal(plans.length, count)
    assert.equal(driver.displays.size, 0)
})

test('原生双指分别按住画面和指示器，只有先按下的一路跟手、提交和轻震', async t => {
    const pulses = []
    t.mock.method(uni, 'vibrateShort', ({ type }) => pulses.push(type))
    const driver = await nativeSwiper()
    const { touch, advance } = driver
    const { find, track, page, props, events } = await example(t, { count: 6, modelValue: 2, indicator: 'dots' },
        { ...driver, controlled: true })
    const dock = find('mio-swiper-dock')
    const marks = () => ['marks', 'guide'].map(name => find('mio-swiper-' + name).style.transform)
    touch(track, 'start', 165, 40)
    touch(track, 'move', 64, 40)
    const held = marks()
    touch(dock, 'start', 125, 144, 10, 2)
    await flush()
    touch(dock, 'move', 235, 144, 10, 2)
    assert.deepEqual(marks(), held)
    assert.equal(translate(page(2)), -101)
    touch(dock, 'end', 235, 144, 10, 2)
    touch(track, 'end', 40, 40)
    await advance(320)
    assert.equal(props.modelValue, 3)
    assert.deepEqual(pulses, [])

    touch(dock, 'start', 125, 144)
    touch(dock, 'move', 137, 144)
    await advance(120)
    assert.equal(find('overlay').index, 4)
    touch(track, 'start', 165, 40, 10, 2)
    await flush()
    touch(track, 'move', 30, 40, 10, 2)
    assert.equal(translate(page(4)), 0)
    touch(track, 'end', 30, 40, 10, 2)
    touch(dock, 'end', 137, 144)
    await advance(320)
    assert.deepEqual(events.filter(([type]) => type === 'change'), [['change', 3], ['change', 4]])
    assert.deepEqual(pulses, ['light'])
    assert.equal(driver.displays.size, 0)
})

test('数字指示器沿侧边拉伸，取消和中途重抓不把回弹带入页码，关闭回弹仍可选页', async t => {
    const { find, props, advance, frames } = await example(t, { count: 5, indicator: 'number', indicatorPosition: 'right' })
    const dock = find('mio-swiper-dock'), shell = find('mio-swiper-number'), digits = find('mio-swiper-digits')
    dock.onTouchstart(finger(20, 100))
    dock.onTouchmove(finger(20, 30))
    await advance(120)
    assert.equal(translate(shell), 0)
    assert.ok(translate(shell, 1) < 0)
    assertIndicatorTravel(shell, 1, indicatorLayout(300, 160, 5, 'number', 'right').span, 1.07)
    for (const i of [0, 1]) assert.ok(Math.abs(scales(shell)[i] * scales(digits)[i] - 1.07) < .001)
    dock.onTouchcancel(finger(20, 30, 0, true))
    await advance(48)
    assert.ok(translate(shell, 1) < 0)
    dock.onTouchstart(finger(20, 50))
    dock.onTouchmove(finger(20, 68))
    await advance(320)
    assert.equal(find('overlay').index, 1)
    assert.equal(translate(shell, 1), 0)
    dock.onTouchmove(finger(20, 180))
    assert.ok(translate(shell, 1) > 0)
    props.bounce = false
    await advance(320)
    assert.equal(translate(shell, 1), 0)
    assert.deepEqual(scales(digits), [1, 1])
    dock.onTouchstart(finger(20, 50))
    dock.onTouchmove(finger(20, 180))
    dock.onTouchend(finger(20, 180, 0, true))
    await advance(320)
    assert.equal(find('overlay').index, 4)
    assert.equal(translate(shell, 1), 0)
    assert.equal(frames.size, 0)
})

test('快选轻震跟随公共、组件和实例开关，末点只补新页，普通翻页不震', async t => {
    const pulses = []
    t.mock.method(uni, 'vibrateShort', ({ type }) => pulses.push(type))
    const config = reactive({ haptic: false, swiper: {} })
    const { find, props, swipe, api, advance } = await example(t, { count: 6, indicator: 'line', motion: 'essential' }, { config })
    const dock = find('mio-swiper-dock')
    dock.onTouchstart(finger(100))
    dock.onTouchmove(finger(122))
    assert.deepEqual(pulses, [])
    config.swiper.haptic = true
    dock.onTouchmove(finger(144))
    assert.equal(pulses.length, 1)
    props.haptic = false
    await flush()
    dock.onTouchmove(finger(166))
    props.haptic = undefined
    config.swiper.haptic = undefined
    await flush()
    dock.onTouchmove(finger(188))
    assert.equal(pulses.length, 1)
    config.haptic = undefined
    dock.onTouchend(finger(250, 20, 0, true))
    await advance(320)
    assert.equal(find('overlay').index, 5)
    assert.deepEqual(pulses, ['light', 'light'])
    swipe(180)
    await advance(320)
    assert.equal(find('overlay').index, 4)
    api.goTo(0, false)
    await flush()
    assert.equal(find('overlay').index, 0)
    assert.equal(pulses.length, 2)
})

test('从后页快选后缩短页数，高亮和刻度都以新范围为准', async t => {
    const { find, props, advance } = await example(t, { count: 7, indicator: 'dots', modelValue: 6 }, { controlled: true })
    const dock = find('mio-swiper-dock')
    dock.onTouchstart(finger(120))
    dock.onTouchmove(finger(108))
    dock.onTouchend(finger(108, 20, 0, true))
    await advance(320)
    assert.equal(props.modelValue, 5)
    props.count = 3
    await advance(320)
    assert.equal(find('overlay').index, 2)
    assert.equal(translate(find('mio-swiper-guide')), 0)
    assert.equal(translate(find('mio-swiper-cursor')), 24)
    assert.equal(translate(find('mio-swiper-window')), 0)
})

test('数字与短条切换保留两路原生手势，垂直指示器让出横移，方向变化中断拖动', async t => {
    const driver = await nativeSwiper()
    const { find, props, track, events } = await example(t, { count: 12, indicator: 'dots', modelValue: 4 },
        { ...driver, controlled: true })
    const { touch, calls, advance } = driver
    for (const mode of ['number', 'line', 'dots']) {
        props.indicator = mode
        props.indicatorPosition = 'right'
        await flush()
        const dock = find('mio-swiper-dock')
        if (mode === 'number') {
            assert.equal(find('mio-count-to').mode, 'roll')
            assert.equal(find('mio-count-to').value, props.modelValue + 1)
        } else assert.ok(find('mio-swiper-cursor'))
        events.length = calls.length = 0
        touch(dock, 'start', 15, 85)
        touch(dock, 'move', 64, 87)
        touch(dock, 'end', 64, 87)
        assert.deepEqual(events, [])
        touch(dock, 'start', 15, 85)
        touch(dock, 'move', 15, 20)
        await flush()
        assert.ok(calls.includes('start'))
        assert.equal(find('overlay').index, 0)
        assert.equal(!!events.find(([k]) => k === 'update'), false)
        if (mode === 'number') assert.equal(find('mio-count-to').value, 1)
        else {
            // 五格短条和七格圆点各有两个备用刻度，切换样式后仍要保持比例。
            assert.equal(indicatorTicks(find).length, mode === 'line' ? 7 : 9)
            assertIndicatorTravel(find('mio-swiper-marks'), 1, indicatorLayout(300, 160, 12, mode, 'right').span, 1)
            assertIndicatorSpacing(find, 1, 1)
        }
        props.indicatorPosition = 'bottom'
        await advance(300)
        assert.deepEqual(events.at(-2), ['end', { index: props.modelValue, cancelled: true }])
        assert.deepEqual(events.at(-1), ['settled', props.modelValue])
        assert.equal(find('overlay').index, props.modelValue)
        calls.length = 0
        touch(track, 'start', 200)
        touch(track, 'move', 30)
        touch(track, 'end', 30)
        await advance(290)
        assert.ok(calls.includes('start'))
        assert.equal(driver.displays.size, 0)
    }
    assert.equal(props.modelValue, 7)
})

test('竖向短窗口按住时映射全程，松手回到中心档，改值接管后旧触摸不能改回', async t => {
    const driver = await nativeSwiper()
    const { find, props, events } = await example(t, { min: 1, max: 12, modelValue: 5, indicator: 'line', indicatorPosition: 'left' },
        { ...driver, controlled: true })
    const { touch, advance } = driver
    const dock = find('mio-swiper-dock')
    const guide = find('mio-swiper-guide')
    touch(dock, 'start', 18, 60)
    await advance(140)
    touch(dock, 'move', 18, 79.2)
    await flush()
    assert.equal(find('overlay').index, 8)
    assert.ok(translate(guide, 1) > 11)
    assert.equal(translate(guide, 0), 0)
    touch(dock, 'end', 18, 79.2)
    await advance(310)
    assert.equal(props.modelValue, 8)
    assert.equal(translate(guide, 1), 0)
    assert.equal(translate(find('mio-swiper-cursor'), 1), 44)
    events.length = 0
    const staleEnd = dock.onTouchend
    touch(dock, 'start', 18, 76)
    touch(dock, 'move', 18, 11)
    await flush()
    assert.equal(find('overlay').index, 1)
    props.modelValue = 9
    await advance(310)
    staleEnd({ ...finger(18, 11, 1, true), type: 'touchend', timeStamp: 1000 })
    await advance(310)
    assert.equal(props.modelValue, 9)
    assert.equal(translate(guide, 1), 0)
    assert.deepEqual(events, [['start', 8], ['end', { index: 8, cancelled: true }], ['settled', 9]])
    touch(dock, 'start', 18, 60)
    touch(dock, 'move', 18, 129)
    touch(dock, 'end', 18, 129)
    await advance(310)
    assert.equal(props.modelValue, 12)
    assert.equal(driver.displays.size, 0)
})

test('兼容输入下取消、受控拒绝、变更范围以及隐藏页面都能收回指示器预览', async t => {
    const { find, props, events, hide, show, advance, frames } = await example(t,
        { min: 1, max: 12, modelValue: 6, indicator: 'number' }, { progress: true })
    const dock = find('mio-swiper-dock')
    const drag = async () => {
        dock.onTouchstart(finger(120))
        dock.onTouchmove(finger(207))
        await flush()
        assert.equal(find('mio-count-to').value, 12)
        assert.equal(props.modelValue, 6)
    }
    await drag()
    dock.onTouchcancel(finger(207, 20, 0, true))
    await advance(300)
    assert.equal(find('overlay').index, 6)
    assert.ok(!events.some(([k]) => k === 'change'))
    await drag()
    dock.onTouchend(finger(207, 20, 0, true))
    await advance(300)
    assert.equal(find('mio-count-to').value, 6)
    assert.deepEqual(events.slice(-4), [['update', 12], ['change', 12], ['progress', 5], ['settled', 6]])
    events.length = 0
    await drag()
    hide()
    await advance(300)
    show()
    await flush()
    assert.equal(find('overlay').index, 6)
    await drag()
    props.max = 4
    await advance(320)
    assert.equal(find('overlay').index, 4)
    assert.equal(find('mio-count-to').value, 4)
    assert.ok(!events.some(([k]) => k === 'change'))
    assert.equal(frames.size, 0)
})

test('边界和指示器按字段继承配置，实例覆盖后可拖动，停用翻页或减少动效按约定生效', async t => {
    const config = reactive({ swiper: { bounce: false, indicatorDraggable: false } })
    const { find, track, props, page, events, advance } = await example(t, { count: 5, indicator: 'dots' }, { config })
    const dock = find('mio-swiper-dock')
    const pull = () => {
        track.onTouchstart(finger(110))
        track.onTouchmove(finger(160))
        const dx = translate(page(0))
        track.onTouchcancel(finger(160, 20, 0, true))
        return dx
    }
    assert.equal(dock.onTouchstart, undefined)
    assert.equal(pull(), 0)
    props.bounce = true
    props.indicatorDraggable = true
    await advance(280)
    assert.ok(pull() > 0)
    props.motion = 'essential'
    await advance(280)
    assert.equal(pull(), 0)
    events.length = 0
    dock.onTouchstart(finger(32))
    dock.onTouchmove(finger(85))
    await flush()
    assert.equal(find('overlay').index, 4)
    assert.doesNotMatch(find('mio-swiper-marks').style.transform, /scale\(1\.0[1-9]/)
    props.swipeable = false
    await advance(350)
    assert.equal(find('overlay').index, 0)
    assert.equal(dock.onTouchstart, undefined)
    assert.equal(events.filter(([k]) => k === 'change').length, 0)
    props.swipeable = true
    props.indicatorDraggable = undefined
    config.swiper.indicatorDraggable = true
    await flush()
    assert.equal(typeof dock.onTouchstart, 'function')
})

test('视差快选直接移入预载海报，邻页各保留原节点，指示器与主场景独立交接', async t => {
    const driver = await nativeSwiper()
    const { advance, touch, plans } = driver
    const { find, page, events, track } = await example(t, { modelValue: 0, count: 4, indicator: 'line',
        circular: true, indicatorPosition: 'right' }, { ...driver, controlled: true,
        child: ({ index }, Layer) => h(Layer, { factor: .36 }, () => h('art-' + index)) })
    const dock = find('mio-swiper-dock')
    let home = page(0), arriving = page(1)
    const original = plans.length
    touch(dock, 'start', 25, 25)
    for (const index of [1, 2, 3]) {
        touch(dock, 'move', 25, 25 + 22 * index)
        await flush()
        assert.equal(page(index - 1), home)
        assert.equal(page(index), arriving)
        assert.equal(translate(arriving), 0)
        assert.equal(translate(find('art-' + index).parent), 0)
        assert.equal(translate(find('mio-swiper-cursor'), 1), 0)
        assert.equal(translate(find('mio-swiper-guide'), 1), 22 * index)
        home = arriving
        arriving = page((index + 1) % 4)
    }
    touch(dock, 'end', 25, 91)
    await advance(270)
    assert.equal(translate(find('mio-swiper-cursor'), 1), 66)
    assert.equal(translate(find('mio-swiper-guide'), 1), 0)
    assert.equal(plans.length, original)
    assert.deepEqual(events.filter(([k]) => k === 'update'), [['update', 3]])
    touch(track, 'start', 220)
    touch(track, 'move', 50)
    touch(track, 'end', 50)
    await advance(310)
    assert.deepEqual(events.at(-1), ['settled', 0])
    assert.equal(translate(find('mio-swiper-cursor'), 1), 0)
    assert.equal(translate(page(0)), 0)
})

for (const reason of ['legacy', 'rejectScene']) {
    test('指示器输入回退后仍能预览和交还主轨道 ' + reason, async t => {
        const driver = await nativeSwiper({ [reason]: true })
        const { find, events, page, swipe: move } = await example(t, { count: 4, indicator: 'dots', modelValue: 1 },
            { ...driver, controlled: true })
        const dock = find('mio-swiper-dock')
        dock.onTouchstart(finger(50))
        dock.onTouchmove(finger(92))
        await flush()
        assert.equal(translate(page(3)), 0)
        assert.equal(find('overlay').index, 3)
        dock.onTouchend(finger(92, 20, 0, true))
        await driver.advance(300)
        assert.deepEqual(events.at(-1), ['settled', 3])
        assert.equal(move(174), true)
        await driver.advance(300)
        assert.deepEqual(events.at(-1), ['settled', 2])
        assert.equal(translate(find('mio-swiper-cursor')), 24)
        assert.equal(driver.displays.size, 0)
    })
}

test('按住指示器暂停轮播，短按不换页，手势取消恢复原页并从头等待', async t => {
    const vibrate = t.mock.method(uni, 'vibrateShort', () => {})
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { find, advance, events, frames } = await example(t, { indicator: 'line', count: 4, autoplay: true, interval: 120 })
    const dock = find('mio-swiper-dock')
    const tick = async ms => { t.mock.timers.tick(ms); await flush() }
    await tick(110)
    dock.onTouchstart(finger(72))
    await tick(350)
    dock.onTouchend(finger(72, 20, 0, true))
    await tick(119)
    assert.deepEqual(events, [])
    assert.equal(vibrate.mock.callCount(), 0)
    dock.onTouchstart(finger(50))
    dock.onTouchmove(finger(116))
    await tick(330)
    assert.equal(find('overlay').index, 3)
    dock.onTouchcancel(finger(116, 20, 0, true))
    await tick(119)
    assert.equal(find('overlay').index, 0)
    assert.deepEqual(events.at(-1), ['settled', 0])
    await tick(1)
    await advance(310)
    assert.deepEqual(events.at(-1), ['settled', 1])
    assert.equal(vibrate.mock.callCount(), 1)
    assert.equal(frames.size, 0)
})

test('全屏以 App 实际页面高度为准，底栏已避开安全区时不再留双份间距', async t => {
    const { readPageViewport } = await import(mioSource('utils/mio/components/page-viewport.ts'))
    const { readPageViewport: readWeb } = await import(mioSource('utils/mio/components/page-viewport.ts', new Set(['WEB'])))
    const original = uni.getWindowInfo
    const win = { windowWidth: 0, screenWidth: 390, windowHeight: 753, screenHeight: 844, safeAreaInsets: { bottom: 34 } }
    uni.getWindowInfo = () => win
    t.after(() => {
        if (original) uni.getWindowInfo = original
        else delete uni.getWindowInfo
    })
    const page = { pageBody: { top: 91, height: 669 } }
    assert.deepEqual(readPageViewport(page), { width: 390, height: 669, safe: 0 })
    assert.deepEqual(readWeb(page), { width: 390, height: 753, safe: 34 })
    page.pageBody.height = 753
    assert.equal(readPageViewport(page).safe, 34)
    page.pageBody.height = 0
    win.windowWidth = 350
    assert.deepEqual(readPageViewport(page), { width: 350, height: 753, safe: 34 })
})
