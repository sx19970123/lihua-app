import test from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, nextTick, ref } from 'vue'
import { setImmediate as flush } from 'node:timers/promises'
import { mioSource, mount } from './runtime.mjs'
import { core, illustrations, svgFile } from './illustration-fixtures.mjs'

const { readSource, imageUrl } = await import(mioSource(core + 'platform/source.ts'))
const wx = new Set(['MP-WEIXIN'])

function platform(t, overrides) {
    const original = globalThis.uni
    globalThis.uni = { ...original, ...overrides }
    t.after(() => { globalThis.uni = original })
}

test('Illustration 内联、编码地址和 Base64 共用 UTF-8 文本，错误地址只报告一次', () => {
    const results = [], failures = []
    const source = '<svg><title>完成 🎉 / 100% + &amp;</title></svg>'
    const base64 = imageUrl(source)
    assert.equal(base64, 'data:image/svg+xml;base64,' + Buffer.from(source).toString('base64'))
    for (const src of [source, 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(source), base64,
        'data:image/svg+xml;base64,@@', 'data:image/svg+xml;base64,L', 'data:image/svg+xml,%ZZ']) {
        const cancel = readSource(src, s => results.push(s), err => failures.push(err))
        cancel()
    }
    assert.deepEqual(results, [source,source,source])
    assert.equal(failures.length,3)
})

test('Illustration 微信和 App 读包内文件，Web 通过请求加载，取消后拒收所有迟到事件', async t => {
    const files = [], requests = [], results = [], errors = []
    platform(t, {
        getFileSystemManager: () => ({ readFile: o => files.push(o) }),
        request(o) {
            requests.push(o)
            return { abort() { o.aborted = true; o.fail(new Error('aborted')) } }
        }
    })
    const src = '/static/done.svg'
    for (const targets of [wx, new Set(['APP','APP-ANDROID']), new Set(['APP','APP-IOS']), new Set(['APP','APP-HARMONY'])]) {
        const api = await import(mioSource(core + 'platform/source.ts',targets))
        const cancel = api.readSource(src, value => results.push(value), err => errors.push(err))
        const read = files.at(-1)
        assert.equal(read.filePath, src)
        assert.equal(read.encoding, 'utf-8')
        cancel()
        read.success({data:'old'})
        read.fail(new Error('old'))
    }
    assert.equal(files.length,4)
    assert.equal(requests.length,0)
    const web = await import(mioSource(core + 'platform/source.ts',new Set(['WEB'])))
    const request = () => web.readSource(src, value => results.push(value), err => errors.push(err))
    const first = request()
    assert.equal(requests[0].url,src)
    requests[0].success({statusCode:200,data:'current'})
    first()
    assert.equal(requests[0].aborted,undefined)
    request()
    requests[1].success({statusCode:404,data:'missing'})
    requests[1].fail(new Error('duplicate'))
    request()
    requests[2].success({statusCode:200,data:{}})
    assert.deepEqual(results,['current'])
    assert.equal(errors.length,2)
    assert.match(errors[0].message,/404/)
    assert.match(errors[1].message,/UTF-8/)
})

test('Illustration 连续换源和卸载取消下载，同地址重试也只交付最新一次的画面', async t => {
    const requests = []
    platform(t, { request(o) {
        requests.push(o)
        return { abort() { o.aborted = true; o.fail(new Error('abort')) } }
    } })
    const src = 'https://example.invalid/illustration.svg'
    const h = await mount(t,'illustration',{src},{ onPageShow(){}, onPageHide(){} })
    h.props.src = src + '?2'
    await nextTick()
    h.props.src = src
    await nextTick()
    assert.equal(requests.length,3)
    assert.ok(requests[0].aborted && requests[1].aborted)
    const respond = (index, name) => requests[index].success({statusCode:200,data:svgFile(name)})
    const controls = h.state.player.controls
    controls.pause()
    controls.seek(.75)
    controls.play()
    respond(2, 'done')
    respond(0, 'done-static')
    requests[1].fail(new Error('stale'))
    const job = h.state.nativeJob.value
    assert.equal(job.movie.figures.length,5)
    assert.equal(h.events.length,0)
    const draws = []
    h.state.nativeReady(job.id, {renderer:'native', render(...a){draws.push(a)}, dispose(){}})
    assert.deepEqual(draws,[[.75,1,false]])
    assert.equal(h.events[1][0],'play')
    h.props.src = src + '?3'
    await nextTick()
    h.unmount()
    respond(3,'security')
    assert.ok(requests[3].aborted)
    assert.equal(h.state.nativeJob.value,null)
    assert.equal(h.events.length,2)
})

test('Illustration 原生宿主只挂载一次，暂停不重传素材，卸载后忽略 init', async t => {
    const file = 'components/mio-illustration/parts/native-illustration.uvue'
    for (const enabled of [true,false]) {
        const movie = illustrations.done
        const id = 'illustration-1', calls = [], target = {}
        const host = await mount(t,file,{idKey:id,movie},{
            attachIllustration(key,view,json) {
                calls.push([key,view,JSON.parse(json)])
                return enabled
            },
            setIllustration(...args) { calls.push(args);return true },
            detachIllustration(key) { calls.push([key]) }
        })
        host.state.host.value = target
        host.state.attach()
        host.state.attach()
        assert.deepEqual(calls,[[id,target,movie]])
        assert.equal(host.events.length,1)
        assert.equal(host.events[0][0],enabled?'ready':'unavailable')
        if (enabled) {
            const surface = host.events[0][2]
            surface.render(.6,2,true)
            surface.render(.7,0,false)
            surface.dispose()
        }
        host.unmount()
        host.state.attach()
        assert.deepEqual(calls.slice(1),enabled?[[id,.6,2,true],[id,.7,0,false],[id]]:[])
    }
})

test('Illustration 鸿蒙原生 init 早于模板 ref 时使用事件元素，空通知不抢跑，超时仅回退一次', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const target = {}, calls = []
    const create = (hooks = {}) => mount(t, 'components/mio-illustration/parts/native-illustration.uvue',
        { idKey: 'late', movie: illustrations.done }, {
            ...hooks,
            attachIllustration(id, element) { calls.push(element); return true },
            setIllustration() { return true }, detachIllustration() {}
        }, {}, new Set(['APP', 'APP-HARMONY']))
    let mounted
    const early = await create({ onMounted(fn) { mounted = fn } })
    early.state.attach({ detail: { element: target } })
    assert.deepEqual(calls, [])
    mounted()
    assert.deepEqual(early.events.map(e => e[0]), ['ready'])
    early.unmount()
    const h = await create()
    h.state.attach()
    h.state.attach({ detail: {} })
    assert.deepEqual(h.events, [])
    h.state.attach({ detail: { element: target } })
    t.mock.timers.tick(100)
    assert.deepEqual(calls, [target, target])
    assert.deepEqual(h.events.map(e => e[0]), ['ready'])
    h.unmount()
    const lateRef = await create()
    lateRef.state.attach({ detail: {} })
    lateRef.state.host.value = target
    t.mock.timers.tick(100)
    assert.deepEqual(lateRef.events.map(e => e[0]), ['ready'])
    lateRef.unmount()
    const missing = await create()
    t.mock.timers.tick(100)
    missing.state.attach({ detail: { element: target } })
    assert.deepEqual(missing.events, [['unavailable', 'late']])
    const gone = await create()
    gone.unmount()
    gone.state.attach({ detail: { element: target } })
    t.mock.timers.tick(100)
    assert.deepEqual(gone.events, [])
    assert.deepEqual(calls, [target, target, target])
})

test('Illustration 微信按组件内可见区域起播，折叠、移出视口、旧回调和首报超时分别处理', async t => {
    t.mock.timers.enable({ apis:['setTimeout'] })
    const { useProgressVisibility } = await import(mioSource('shared/mio/progress/visibility.ts',wx))
    const observers = []
    const owner = { $scope: {
        createIntersectionObserver(options) {
            const observer = {
                options, relativeToViewport(margin) { this.margin=margin;return this },
                observe(selector, fn) { this.selector=selector;this.report=ratio=>fn({intersectionRatio:ratio}) },
                disconnect() { this.closed=true }
            }
            observers.push(observer)
            return observer
        }
    } }
    const active = ref(true), root = ref({}), scope = effectScope()
    t.after(() => scope.stop())
    const visible = scope.run(() => useProgressVisibility(root,active,owner,'.mio-illustration',{waitForEntry:true,buffer:0}))
    const first=observers[0]
    assert.equal(first.selector,'.mio-illustration')
    assert.equal(first.options.initialRatio,.5)
    assert.equal(first.margin.top,0)
    assert.equal(visible.value,false)
    first.report(0)
    t.mock.timers.tick(600)
    assert.equal(visible.value,false)
    first.report(1)
    assert.equal(visible.value,true)
    first.report(0)
    assert.equal(visible.value,false)
    active.value=false
    await nextTick()
    assert.ok(first.closed)
    active.value=true
    await nextTick()
    first.report(1)
    assert.equal(visible.value,false)
    t.mock.timers.tick(500)
    assert.equal(visible.value,true)
    observers[1].report(0)
    assert.equal(visible.value,false)
    scope.stop()
    assert.ok(observers[1].closed)
})

for (const target of ['APP-ANDROID', 'APP-IOS']) {
    test('Illustration ' + target + ' 用原生布局限幅，快速卸载后仍能恢复暂停帧', async t => {
        const { mountCanvas } = await import(mioSource(core + 'platform/canvas.ts',new Set(['APP',target])))
        t.mock.timers.enable({ apis:['Date','setTimeout'], now:10000 })
        const commands = [], failures = [], loads = []
        const ctx = {
            canvas:Object.freeze({width:1,height:1}),
            setTransform(){}, clearRect(...args){commands.push(args)}, beginPath(){}, moveTo(){}, lineTo(){},
            bezierCurveTo(){}, closePath(){}, stroke(){}, fill(){}, setLineDash(){}
        }
        platform(t,{
            getWindowInfo:()=>({pixelRatio:3}),
            createCanvasContextAsync(o){o.success({getContext:()=>ctx})}
        })
        const style = ref('')
        let box = {width:2730,height:1400}
        const root = {getBoundingClientRectAsync:async()=>box}
        async function open() {
            const previous = loads.length
            const canvas = mountCanvas('stage',illustrations.done,{},root,surface=>{
                loads.push(surface)
                surface.render(.8)
            },reason=>failures.push(reason),style)
            // 取上下文前就约束布局。只读宽高不参与写入或估算。
            assert.match(style.value,/max-width:1365px;max-height:1365px/)
            await flush()
            assert.equal(loads.length,previous+1)
            return canvas
        }
        const wide = await open()
        assert.deepEqual(commands.at(-1),[0,0,4095,2100])
        assert.match(style.value,/scale\(2\)/)
        wide.dispose()
        box = {width:240,height:160}
        const closed = await open()
        const reduced = target==='APP-IOS'
        assert.deepEqual(commands.at(-1),reduced?[0,0,240,160]:[0,0,720,480])
        closed.dispose()
        const paused = await open()
        t.mock.timers.tick(750)
        await flush()
        assert.equal(loads.length,3)
        assert.equal(commands.length,reduced?4:3)
        assert.deepEqual(commands.at(-1),[0,0,720,480])
        paused.dispose()
        t.mock.timers.tick(3100)
        const idle = await open()
        assert.deepEqual(commands.at(-1),[0,0,720,480])
        idle.dispose()
        assert.deepEqual(failures,[])
    })
}

test('Illustration 微信画布忽略过期量测，暂停时按新尺寸重绘，销毁释放高分屏缓存与窗口监听', async t => {
    const { mountCanvas } = await import(mioSource(core + 'platform/canvas.ts',wx))
    const measures = [], commands = [], failures = []
    let surface, listener
    const ctx = {
        canvas:{width:0,height:0},
        setTransform(){}, clearRect(...args){commands.push(args)}, beginPath(){}, moveTo(){}, lineTo(){},
        bezierCurveTo(){}, closePath(){}, stroke(){}, fill(){}, setLineDash(){}
    }
    platform(t,{
        getWindowInfo:()=>({pixelRatio:3}),
        createCanvasContextAsync(o){o.success({getContext:() => ctx})},
        createSelectorQuery() {
            return { in(){return this},select(){return this},boundingClientRect(){return this},exec(fn){measures.push(fn)} }
        },
        onWindowResize(fn){listener=fn},
        offWindowResize(fn){assert.equal(fn,listener);listener=null}
    })
    const canvas = mountCanvas('stage',illustrations.done,{},null,value=>{surface=value},reason=>failures.push(reason),ref(''))
    await nextTick()
    listener()
    measures[1]([{width:240,height:160}])
    measures[0]([{width:1,height:1}])
    await flush()
    assert.deepEqual(ctx.canvas,{width:720,height:480})
    surface.render(.5)
    canvas.refresh()
    measures[2]([{width:6000,height:3000}])
    await flush()
    assert.deepEqual(commands,[[0,0,720,480],[0,0,4096,2048]])
    listener()
    surface.dispose()
    canvas.dispose()
    measures[3]([{width:360,height:120}])
    await flush()
    assert.deepEqual(ctx.canvas,{width:1,height:1})
    assert.equal(listener,null)
    assert.equal(commands.length,2)
    assert.deepEqual(failures,[])
})
