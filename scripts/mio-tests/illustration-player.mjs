import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, ref, shallowRef } from 'vue'
import { loadComponent, mioSource, mount } from './runtime.mjs'
import { configNode, mountConfigTree, Provider } from './config-fixture.mjs'
import { core, svgFile } from './illustration-fixtures.mjs'

const { createPlayer } = await import(mioSource(core + 'player.ts'))

// 虚拟单调时钟与一次性唤醒分开计数，原生播放期间禁止逐帧调用脚本层。
function fixture(renderer = 'canvas', handlers = {}) {
    let now = 0, frame = null, wake = null, released = 0, schedules = 0
    const events = [], renders = [], active = []
    const timer = {
        now: () => now,
        subscribe(callback) {
            assert.equal(frame, null)
            schedules++
            frame = callback
            return () => { frame = null }
        },
        wake(ms, callback) {
            assert.equal(wake, null)
            schedules++
            wake = { at: now + ms, callback }
            return () => { wake = null }
        }
    }
    const surface = {
        renderer, render(...args) { renders.push(args) }, dispose() { released++ }
    }
    const player = createPlayer({
        active: value => active.push(value), load: () => events.push('load'),
        play: () => events.push('play'), pause: () => events.push('pause'),
        ended: () => events.push('ended'), failed: reason => assert.fail(String(reason)), ...handlers
    }, timer)
    player.reset(true)
    player.visibility(true)
    return {
        player, c: player.controls, events, renders, surface, active,
        attach(duration = 1.6, loop = false) { player.ready(surface, duration, loop) },
        tick(ms) {
            now += ms
            frame?.(now)
            if (wake && wake.at <= now + 1e-7) {
                const callback = wake.callback
                wake = null
                callback(now)
            }
        },
        get schedules() { return schedules }, get released() { return released },
        get subscribed() { return !!frame }, get wake() { return wake }
    }
}

for (const backend of ['native','canvas']) {
    test('Illustration ' + backend + ' 加载回调内先定位再暂停，只绘制选中的帧且不短暂起播', () => {
        const f = fixture(backend, { load(info) {
            f.c.seek(info.duration / 2)
            f.c.pause()
            assert.equal(f.c.currentTime, .8)
        } })
        f.attach()
        assert.deepEqual(f.events, [])
        assert.deepEqual(f.renders, [[.8, 0, false]])
        assert.ok(!f.subscribed && !f.wake)
        f.c.play()
        f.tick(100)
        assert.equal(f.c.currentTime, .9)
        assert.deepEqual(f.events, ['play'])
    })

    test('Illustration ' + backend + ' 停帧时切换循环、倍速和重复定位不重绘，恢复播放应用最新配置', () => {
        const f = fixture(backend)
        f.attach()
        f.tick(500)
        f.c.pause()
        const count = f.renders.length
        f.player.configure(2, true, false)
        f.c.seek(.5)
        assert.equal(f.renders.length, count)
        assert.ok(!f.subscribed && !f.wake)
        f.c.play()
        assert.deepEqual(f.renders.at(-1), [.5, 2, true])
        f.tick(600)
        assert.ok(Math.abs(f.c.currentTime - .1) < 1e-6)
        f.c.stop()
        const stopped = f.renders.length
        f.c.stop()
        assert.equal(f.renders.length, stopped)
        f.player.reset(false)
        f.attach()
        assert.equal(f.renders.length, stopped + 1)
        assert.deepEqual(f.renders.at(-1), [0, 0, true])
    })

    test('Illustration ' + backend + ' 暂停、续播、倍速、停止、重播和自然结束只通知一次', () => {
        const f = fixture(backend)
        const { player, c, events, renders } = f
        f.attach()
        assert.equal(c.duration, 1.6)
        assert.deepEqual(events, ['load', 'play'])
        assert.equal(f.subscribed, backend === 'canvas')
        if (backend === 'native') assert.equal(f.wake.at, 1600)
        c.play()
        f.tick(250)
        assert.equal(c.currentTime, .25)
        if (backend === 'native') assert.equal(renders.length, 1)
        c.pause()
        c.pause()
        f.tick(2000)
        assert.equal(c.currentTime, .25)
        assert.deepEqual(renders.at(-1), [.25, 0, false])
        assert.ok(!f.subscribed && !f.wake)
        c.seek(.5)
        c.play()
        f.tick(250)
        player.configure(2, false, false)
        assert.deepEqual(renders.at(-1), [.75, 2, false])
        f.tick(426)
        f.tick(1000)
        assert.equal(c.currentTime, c.duration)
        assert.deepEqual(events, ['load','play','pause','play','ended'])
        assert.deepEqual(renders.at(-1), [1.6,0,false])
        assert.ok(!f.subscribed && !f.wake)
        c.play()
        assert.equal(c.currentTime, 0)
        f.tick(500)
        c.replay()
        assert.equal(c.currentTime, 0)
        f.tick(100)
        c.stop()
        assert.deepEqual(renders.at(-1), [0,0,false])
        assert.equal(f.active.at(-1), false)
        player.reset()
        assert.equal(f.released, 1)
        assert.equal(c.duration, 0)
        assert.ok(!f.subscribed && !f.wake)
    })

    test('Illustration ' + backend + ' 隐藏保留意图，显式暂停后重新入屏不唤醒，静止态无帧任务', () => {
        const f = fixture(backend)
        const { player, c } = f
        player.visibility(false)
        f.attach()
        f.tick(1800)
        assert.equal(c.currentTime, 0)
        assert.deepEqual(f.events, ['load'])
        player.visibility(true)
        f.tick(250)
        player.visibility(false)
        f.tick(8000)
        assert.equal(c.currentTime, .25)
        assert.ok(!f.subscribed && !f.wake && f.active.at(-1))
        player.visibility(true)
        f.tick(250)
        assert.equal(c.currentTime, .5)
        player.visibility(false)
        c.pause()
        player.visibility(true)
        assert.ok(!f.subscribed && !f.wake && !f.active.at(-1))
        c.play()
        player.configure(1, true, true)
        assert.deepEqual(f.renders.at(-1), [1.6,0,true])
        c.replay()
        c.seek(0)
        player.configure(1, true, false)
        assert.equal(c.currentTime,1.6)
        assert.ok(!f.subscribed && !f.wake)
        c.replay()
        f.tick(150)
        assert.equal(c.currentTime,.15)
        player.reset()
        assert.ok(!f.subscribed && !f.wake)
    })

    test('Illustration ' + backend + ' 等效配置沿用画面和时钟，换源仍区分显式关闭循环与继承', () => {
        const f = fixture(backend)
        for (const loop of [false, undefined]) {
            f.attach(2, false)
            f.tick(250)
            const renders = f.renders.length, schedules = f.schedules
            f.player.configure(1, loop, false)
            f.player.configure(0, loop, false)
            assert.equal(f.renders.length, renders)
            assert.equal(f.schedules, schedules)
            f.tick(250)
            assert.equal(f.c.currentTime, .5)
            f.player.reset(true)
            f.attach(2, true)
            assert.deepEqual(f.renders.at(-1), [0, 1, loop ?? true])
            f.player.reset(true)
        }
    })

    test('Illustration ' + backend + ' 继承文件循环，显式 false 和撤销在当前时间继续，跳过多轮无漂移', () => {
        const f = fixture(backend)
        f.attach(2, true)
        f.tick(11250)
        assert.equal(f.c.currentTime,1.25)
        assert.equal(f.wake, null)
        f.player.configure(0, false, false)
        f.tick(500)
        assert.equal(f.c.currentTime,1.75)
        f.player.configure(NaN, undefined, false)
        f.tick(500)
        assert.equal(f.c.currentTime,.25)
        f.c.seek(-3)
        assert.equal(f.c.currentTime,0)
        f.c.seek(Infinity)
        assert.equal(f.c.currentTime,0)
        f.c.seek(99)
        assert.equal(f.c.currentTime,2)
        assert.ok(!f.subscribed && !f.wake)
        assert.ok(!f.events.includes('ended'))
    })
}

test('Illustration 加载前的暂停和定位有效，load 中可直接切换素材或取消自动播放', () => {
    const f = fixture()
    f.c.pause()
    f.c.seek(.4)
    f.attach()
    assert.equal(f.c.currentTime,.4)
    assert.deepEqual(f.events,['load'])
    f.c.play()
    f.player.reset(true)
    f.attach()
    assert.equal(f.c.currentTime,0)
    assert.equal(f.released,1)
    const early = fixture('native',{load:() => early.c.pause()})
    early.attach()
    assert.ok(!early.wake)
    assert.deepEqual(early.events,[])
    const reset = fixture('canvas',{load:() => reset.player.reset()})
    reset.attach()
    assert.deepEqual(reset.renders,[])
    assert.equal(reset.released,1)
})

test('Illustration 播放中绘制失败后只上报一次并撤销全部任务', () => {
    const failures = []
    const f = fixture('canvas',{failed: error => failures.push(error.message)})
    f.attach()
    f.surface.render = () => { throw Error('context lost') }
    f.tick(16)
    f.tick(500)
    assert.deepEqual(failures,['context lost'])
    assert.equal(f.released,1)
    assert.equal(f.subscribed,false)
    assert.equal(f.c.duration,0)
})

const hooks = { onPageHide() {}, onPageShow() {} }
const source = svgFile('done')

test('Illustration Vue 入口只为活动文件分配播放层，换源和卸载忽略迟到的图片和原生挂载事件', async t => {
    const host = await mount(t, 'illustration', { src:source, autoplay:false, rootClass:'stage', rootStyle:['height: 120px',{width:'100%'}] }, hooks)
    const { state, events, props } = host
    await nextTick()
    const first = state.nativeJob.value
    assert.equal(first.movie.duration,1.6)
    assert.equal(state.rootStyle.value.height,'120px')
    assert.equal(state.rootStyle.value.width,'100%')
    assert.equal(state.imageNodes.value.length,0)
    let released = 0
    const surface = { renderer:'native', render(){}, dispose(){released++} }
    state.nativeReady(first.id,surface)
    assert.deepEqual(events,[['load',{duration:1.6,renderer:'native'}]])
    props.src = svgFile('done-static')
    delete props.rootStyle
    delete props.rootClass
    await nextTick()
    assert.deepEqual(state.rootStyle.value,{})
    assert.equal(state.nativeJob.value,null)
    assert.equal(released,1)
    const request = state.imageNodes.value[0]
    assert.match(request.src,/^data:image\/svg\+xml;base64,/)
    request.onLoad()
    assert.deepEqual(events.at(-1),['load',{duration:0,renderer:'image'}])
    state.player.controls.replay()
    assert.equal(events.length,2)
    props.src = svgFile('security')
    await nextTick()
    request.onError()
    state.nativeReady(first.id,surface)
    assert.equal(released,2)
    assert.equal(events.length,2)
    assert.notEqual(first.id,state.nativeJob.value.id)
    state.nativeReady(state.nativeJob.value.id,surface)
    host.unmount()
    assert.equal(released,3)
    assert.equal(state.active.value,false)
})

test('Illustration 五端路径形变只加载一张完成图，换源后忽略旧事件，损坏文件仍可恢复', async t => {
    for (const flags of [['WEB'],['MP-WEIXIN'],['APP','APP-ANDROID'],['APP','APP-IOS'],['APP','APP-HARMONY']]) {
        const src = svgFile('done-morph')
        const { state, events, props, unmount } = await mount(t,'illustration',{src,autoplay:true,loop:true},hooks,{},new Set(flags))
        await nextTick()
        assert.equal(state.canvasId.value,'')
        assert.ok(!state.nativeJob?.value)
        const [request] = state.imageNodes.value
        const still = Buffer.from(request.src.split(',')[1],'base64').toString()
        assert.match(still,/M138 114 C151 125/)
        assert.doesNotMatch(still,/animate/)
        assert.deepEqual(events,[])
        request.onLoad()
        state.player.controls.play()
        state.player.controls.replay()
        state.player.controls.seek(1)
        assert.equal(state.player.controls.currentTime,0)
        assert.equal(state.active.value,false)
        assert.deepEqual(events,[['load',{duration:0,renderer:'image'}]])
        props.src = '<svg><g></svg>'
        await nextTick()
        assert.equal(events[1][0],'error')
        assert.equal(events[1][1].code,'parse')
        props.src = src
        await nextTick()
        const [stale] = state.imageNodes.value
        props.src = svgFile('done-static')
        await nextTick()
        stale.onLoad()
        stale.onError()
        assert.equal(events.length,2)
        state.imageNodes.value[0].onLoad()
        assert.deepEqual(events[2],['load',{duration:0,renderer:'image'}])
        unmount()
    }
})

test('Illustration 组件中多端回退使用相同时间轴，错误后换回有效文件并取消未就绪画布', async t => {
    for (const flags of [['WEB'],['MP-WEIXIN'],['APP','APP-ANDROID'],['APP','APP-IOS'],['APP','APP-HARMONY']]) {
        const parts = []
        const host = await mount(t,'illustration',{src:'<bad/>'},{
            ...hooks,
            mountCanvas(id,movie,owner,root,ready) {
                const part = {id,movie,ready,disposed:false}
                parts.push(part)
                return { dispose(){ part.disposed=true },refresh(){} }
            }
        },{},new Set(flags))
        await nextTick()
        assert.equal(host.events[0][1].code,'parse')
        host.props.src = source
        await nextTick()
        if (flags.includes('APP')) {
            const job = host.state.nativeJob.value
            host.state.fallback('previous')
            assert.equal(parts.length,0)
            host.state.fallback(job.id)
            assert.equal(host.state.nativeJob.value,null)
        }
        assert.equal(parts.length,1)
        assert.equal(parts[0].movie.duration,1.6)
        host.props.src = ''
        await nextTick()
        assert.ok(parts[0].disposed)
        assert.equal(host.state.canvasId.value,'')
        host.unmount()
    }
})

test('Illustration 尺寸逐层撤销到中号，实例换档不更换原生视图或重置暂停位置', async t => {
    const component = await loadComponent(mioSource('components/mio-illustration/mio-illustration.uvue'), hooks)
    const app = shallowRef({ size:'small', illustration:{ size:'large', platform:{ 'app-ios':{size:'medium'} } } })
    const local = shallowRef({illustration:{size:'small'}})
    const item = configNode(component, {src:source, size:'large', autoplay:false})
    const sibling = configNode(component, {src:source, autoplay:false})
    mountConfigTree(t, () => [h(Provider,{config:local.value},item.render),sibling.render()], app)
    await nextTick()
    const job = item.state.nativeJob.value
    item.state.nativeReady(job.id,{renderer:'native',render(){},dispose(){}})
    item.state.player.controls.seek(.8)
    assert.equal(item.state.size.value,'large')
    assert.equal(sibling.state.size.value,'medium')
    delete item.props.size
    await nextTick()
    assert.equal(item.state.size.value,'small')
    local.value = undefined
    await nextTick()
    assert.equal(item.state.size.value,'medium')
    app.value = {size:'small', illustration:{size:'large'}}
    await nextTick()
    assert.equal(item.state.size.value,'large')
    app.value = {size:'small'}
    await nextTick()
    assert.equal(item.state.size.value,'small')
    app.value = undefined
    await nextTick()
    assert.equal(item.state.size.value,'medium')
    assert.equal(item.state.nativeJob.value,job)
    assert.equal(item.state.player.controls.currentTime,.8)
    assert.deepEqual(item.events,[['load',{duration:1.6,renderer:'native'}]])
})

test('Illustration 微信等值样式不触发量测，修改或撤销尺寸沿用同一帧', async t => {
    let mounts = 0, refreshes = 0
    const host = await mount(t,'illustration',{src:source,autoplay:false},{
        ...hooks,
        mountCanvas(id,movie,owner,root,ready) {
            mounts++
            ready({renderer:'canvas',render(){},dispose(){}})
            return { dispose(){}, refresh(){refreshes++} }
        }
    },{},new Set(['MP-WEIXIN']))
    await nextTick()
    host.state.player.controls.seek(.8)
    const initial = refreshes
    host.props.size = 'large'
    await nextTick()
    assert.equal(refreshes,initial + 1)
    host.props.rootStyle = ['width:120px',{height:'120px'}]
    await nextTick()
    assert.equal(refreshes,initial + 2)
    host.props.rootStyle = {height:'120px',width:'120px'}
    await nextTick()
    assert.equal(refreshes,initial + 2)
    host.props.rootStyle.width = '180px'
    await nextTick()
    assert.equal(refreshes,initial + 3)
    delete host.props.size
    delete host.props.rootStyle
    await nextTick()
    assert.equal(refreshes,initial + 4)
    assert.deepEqual(host.state.rootStyle.value,{})
    assert.equal(host.state.size.value,'medium')
    assert.equal(host.state.player.controls.currentTime,.8)
    assert.equal(mounts,1)
    assert.deepEqual(host.events,[['load',{duration:1.6,renderer:'canvas'}]])
})

test('Illustration 配置按应用、平台、局部、实例逐层撤销，系统减少动态效果始终可停播', async t => {
    const reduced = ref(false)
    const component = await loadComponent(mioSource('components/mio-illustration/mio-illustration.uvue'), {
        ...hooks, useReducedMotion:()=>reduced
    })
    const app = shallowRef({motion:'essential', illustration:{motion:'full',platform:{app:{motion:'full'},'app-ios':{motion:'essential'}}}})
    const local = shallowRef({illustration:{motion:'full'}})
    const item = configNode(component, {src:source, motion:'essential', autoplay:false})
    const sibling = configNode(component, {src:source, autoplay:false})
    mountConfigTree(t, () => [h(Provider,{config:local.value},item.render),sibling.render()],app)
    await nextTick()
    const renders=[]
    const surface = {renderer:'native',render(...args){renders.push(args)},dispose(){}}
    item.state.nativeReady(item.state.nativeJob.value.id,surface)
    assert.deepEqual(renders.at(-1),[1.6,0,false])
    assert.equal(item.state.essential.value,true)
    assert.equal(sibling.state.essential.value,true)
    delete item.props.motion
    await nextTick()
    assert.equal(item.state.essential.value,false)
    assert.equal(item.state.player.controls.currentTime,1.6)
    local.value=undefined
    await nextTick()
    assert.equal(item.state.essential.value,true)
    app.value={motion:'essential',illustration:{motion:'full'}}
    await nextTick()
    assert.equal(item.state.essential.value,false)
    app.value={motion:'essential'}
    await nextTick()
    assert.equal(item.state.essential.value,true)
    app.value=undefined
    await nextTick()
    assert.equal(item.state.essential.value,false)
    reduced.value=true
    await nextTick()
    assert.equal(item.state.essential.value,true)
})
