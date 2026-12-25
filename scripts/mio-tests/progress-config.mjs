import assert from 'node:assert/strict'
import test from 'node:test'
import { h, nextTick, reactive, shallowRef } from 'vue'
import { configNode, mountConfigTree, Provider } from './config-fixture.mjs'
import { loadComponent, mioSource, mount } from './runtime.mjs'

const file = mioSource('components/mio-progress/mio-progress.uvue')
const Progress = await loadComponent(file, { onPageShow() {}, onPageHide() {} })

test('进度条逐字段读取应用、平台和局部配置，外层的 false 可被内层或实例逐个覆盖及撤销', async t => {
    const options = reactive({
        size: 'large', motion: 'essential',
        progress: {
            pulse: true, pressable: false, showValue: false, color: 'success',
            platform: { app: { thick: true, color: 'danger' }, 'app-ios': { color: 'purple' } }
        }
    })
    const local = shallowRef({ progress: { thick: false, showValue: true, platform: { app: { motion: 'full' } } } })
    const child = configNode(Progress, { value: 23 }), sibling = configNode(Progress, { value: 54 })
    mountConfigTree(t, () => [h(Provider, { config: local.value }, child.render), sibling.render()], options)
    const a = child.state, b = sibling.state
    assert.equal(a.config.size.value, 'large')
    assert.equal(a.breadth.value, 5)
    assert.equal(b.breadth.value, 32)
    assert.equal(b.reading.value, false)
    assert.equal(a.reading.value, true)
    assert.equal(a.config.color.value, 'purple')
    assert.equal(a.showPulse.value, true)
    assert.equal(a.full.value, true)
    assert.equal(b.full.value, false)
    assert.equal(a.pressable.value, false)
    Object.assign(child.props, {
        size: 'small', pressable: true, showValue: false, pulse: false,
        motion: 'essential', color: '', trackColor: '#123456'
    })
    await nextTick()
    assert.equal(a.breadth.value, 3)
    assert.equal(a.pressable.value, true)
    assert.equal(a.reading.value, false)
    assert.equal(a.showPulse.value, false)
    assert.equal(a.full.value, false)
    assert.equal(a.config.color.value, '')
    assert.equal(a.config.trackColor.value, '#123456')
    for (const key of Object.keys(child.props)) if (key !== 'value') delete child.props[key]
    await nextTick()
    assert.equal(a.breadth.value, 5)
    assert.equal(a.showPulse.value, true)
    assert.equal(a.full.value, true)
    local.value = { size: 'small', progress: { color: 'orange', trackColor: '#eeeeee' } }
    await nextTick()
    assert.equal(a.config.color.value, 'orange')
    assert.equal(b.config.color.value, 'purple')
    assert.equal(a.breadth.value, 24)
    assert.equal(a.reading.value, false)
    assert.equal(a.config.trackColor.value, '#eeeeee')
    local.value = undefined
    delete options.progress.platform['app-ios']
    await nextTick()
    assert.equal(a.breadth.value, 32)
    assert.equal(a.config.color.value, 'danger')
    assert.equal(a.config.trackColor.value, '')
    delete options.progress
    await nextTick()
    assert.equal(a.full.value, false)
    assert.equal(a.breadth.value, 5)
    assert.equal(a.config.color.value, 'primary')
    assert.equal(a.showValue.value, true)
    assert.equal(a.pressable.value, true)
    assert.equal(a.pulse.value, false)
    assert.equal(a.value.value, 23)
    assert.equal(b.value.value, 54)
})

test('进度条未设局部值时继承公共尺寸和动效，实例范围、阶段和格式化始终独立', async t => {
    const local = shallowRef({ motion: 'essential', progress: { size: 'small', showValue: false } })
    const app = shallowRef({ size: 'large', progress: { motion: 'full', pulse: true, showValue: true } })
    const item = configNode(Progress, {
        value: 25, min: 20, max: 30, phase: 'paused', valueFormatter: ({ percent }) => percent + ' / 100'
    })
    mountConfigTree(t, () => h(Provider, { config: local.value }, item.render), app)
    const s = item.state
    assert.equal(s.full.value, false)
    assert.equal(s.reading.value, false)
    assert.equal(s.text.value, '')
    assert.equal(s.effect.value, '')
    local.value = undefined
    await nextTick()
    assert.equal(s.full.value, true)
    assert.equal(s.reading.value, true)
    assert.equal(s.text.value, '50 / 100')
    assert.equal(s.config.size.value, 'large')
    app.value = undefined
    await nextTick()
    assert.equal(s.config.size.value, 'medium')
    assert.equal(s.pulse.value, false)
    assert.equal(s.text.value, '50 / 100')
})

async function upload(t) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
    const page = {}
    const { state, unmount } = await mount(t, 'pages/component/progress.uvue', {}, {
        onShow(fn) { page.show = fn }, onHide(fn) { page.hide = fn }
    })
    return { ...state, tick: ms => t.mock.timers.tick(ms), ...page, unmount }
}

test('模拟上传可在传输中暂停续传，收尾校验失败保留 100%，重试后才完成', async t => {
    const demo = await upload(t)
    const { toggleUpload, previewPhase, tick, uploaded, phase } = demo
    toggleUpload()
    assert.equal(phase.value, 'preparing')
    tick(1800)
    assert.equal(phase.value, 'running')
    tick(1750)
    toggleUpload()
    assert.equal(uploaded.value, 35)
    assert.equal(phase.value, 'paused')
    tick(12000)
    assert.equal(uploaded.value, 35)
    toggleUpload()
    tick(3250)
    assert.equal(phase.value, 'finishing')
    assert.equal(uploaded.value, 100)
    previewPhase('failed')
    tick(3000)
    assert.equal(phase.value, 'failed')
    assert.equal(uploaded.value, 100)
    toggleUpload()
    assert.equal(uploaded.value, 0)
    tick(8799)
    assert.equal(phase.value, 'finishing')
    tick(1)
    assert.equal(phase.value, 'completed')
    assert.equal(demo.busy.value, false)
})

test('预览阶段点暂停再点进行会从原读数续传，重复点进行不会中断上传', async t => {
    const { previewPhase, tick, uploaded, phase, action, uploadHint } = await upload(t)
    previewPhase('paused')
    tick(5000)
    assert.equal(uploaded.value, 62)
    previewPhase('running')
    assert.equal(uploaded.value, 62)
    assert.equal(action.value, '暂停上传')
    assert.equal(uploadHint.value, '正在传输文件')
    tick(500)
    assert.equal(uploaded.value, 72)
    previewPhase('running')
    tick(1400)
    assert.equal(phase.value, 'finishing')
    tick(2000)
    assert.equal(phase.value, 'completed')
})

test('主按钮暂停后也能点进行续传，连续暂停保留零进度和不足一个百分点的时间', async t => {
    const { toggleUpload, previewPhase, tick, uploaded, phase } = await upload(t)
    toggleUpload()
    tick(1825)
    toggleUpload()
    assert.equal(phase.value, 'paused')
    assert.equal(uploaded.value, 0)
    tick(6000)
    previewPhase('paused')
    assert.equal(uploaded.value, 0)
    previewPhase('running')
    tick(4974)
    assert.equal(phase.value, 'running')
    assert.equal(uploaded.value, 99)
    tick(1)
    assert.equal(phase.value, 'finishing')
})

test('模拟页手动预览接管上传，离页不再唤醒，返回校准阶段，卸载丢弃旧计时', async t => {
    const { show, hide, unmount, toggleUpload, previewPhase, tick, uploaded, phase } = await upload(t)
    toggleUpload()
    tick(2100)
    hide()
    tick(3500)
    assert.equal(uploaded.value, 6)
    show()
    assert.equal(uploaded.value, 76)
    previewPhase('paused')
    tick(10000)
    show()
    assert.equal(phase.value, 'paused')
    toggleUpload()
    hide()
    tick(3500)
    show()
    assert.equal(phase.value, 'completed')
    previewPhase('running')
    assert.equal(uploaded.value, 62)
    toggleUpload()
    tick(1800)
    unmount()
    tick(9000)
    assert.equal(phase.value, 'running')
    assert.equal(uploaded.value, 0)
})
