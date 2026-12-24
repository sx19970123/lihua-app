import assert from 'node:assert/strict'
import test from 'node:test'
import { mioSource } from './runtime.mjs'

const { compileFormat } = await import(mioSource('shared/mio/count-down/format.ts'))

test('CountDown 默认按秒统一进位，最后 1 毫秒仍显示 1 秒', () => {
    const { step, render } = compileFormat()
    assert.equal(step, 1000)
    assert.equal(render(60000, true).current.text, '00:01:00')
    assert.equal(render(59001, true).current.text, '00:01:00')
    assert.equal(render(59000, true).current.text, '00:00:59')
    assert.equal(render(Number.MIN_VALUE, true).current.text, '00:00:01')
    assert.deepEqual(render(1, true).current, {
        remaining: 1, totalSeconds: 1, running: true, text: '00:00:01',
        days: 0, hours: 0, minutes: 0, seconds: 1, milliseconds: 0,
    })
})

test('CountDown 最高单位累加，插槽状态始终按自然进制拆分', () => {
    assert.deepEqual(compileFormat('mm:ss').render(5400000, false).current, {
        remaining: 5400000, totalSeconds: 5400, running: false, text: '90:00',
        days: 0, hours: 1, minutes: 30, seconds: 0, milliseconds: 0,
    })
    const { render } = compileFormat('s 秒后重发')
    assert.equal(render(60000, true).current.text, '60 秒后重发')
    assert.equal(render(59000, true).current.text, '59 秒后重发')
    const duration = (2 * 86400 + 12 * 3600 + 30 * 60 + 59) * 1000
    assert.equal(compileFormat().render(duration, true).current.text, '60:30:59')
    assert.equal(compileFormat('DD 天 HH:mm:ss').render(duration, true).current.text, '02 天 12:30:59')
    assert.equal(compileFormat('D天H时m分s秒').render(86400000, true).current.text, '1天0时0分0秒')
    assert.equal(compileFormat('mm:ss').render(duration, true).current.text, '3630:59')
})

test('CountDown 按最小单位决定更新间隔，取整不改变真实剩余时间和总秒数', () => {
    const { step, render } = compileFormat('HH:mm')
    assert.equal(step, 60000)
    assert.deepEqual(render(3540000.5, true).current, {
        remaining: 3540000.5, totalSeconds: 3541, running: true, text: '01:00',
        days: 0, hours: 1, minutes: 0, seconds: 0, milliseconds: 0,
    })
    assert.equal(compileFormat('D 天 HH 小时').step, 3600000)
    const byDay = compileFormat('DD')
    assert.equal(byDay.step, 86400000)
    assert.equal(byDay.render(1, false).current.text, '01')
    assert.equal(byDay.render(86400000, false).current.text, '01')
    assert.equal(byDay.render(86400001, false).current.text, '02')
    assert.deepEqual(byDay.render(Number.MAX_SAFE_INTEGER, false).current, {
        remaining: Number.MAX_SAFE_INTEGER, totalSeconds: 9007199254741, running: false, text: '104249992',
        days: 104249992, hours: 0, minutes: 0, seconds: 0, milliseconds: 0,
    })
})

test('CountDown 小数秒按位取整并跨秒、分钟和天进位', () => {
    for (const [fraction, step, tiny, minute] of [
        ['S', 100, '00:00.1', '01:00.0'],
        ['SS', 10, '00:00.01', '01:00.00'],
        ['SSS', 1, '00:00.001', '01:00.000'],
    ]) {
        const format = compileFormat('mm:ss.' + fraction)
        assert.equal(format.step, step)
        assert.equal(format.render(1, true).current.text, tiny)
        assert.equal(format.render(1, true).current.milliseconds, step)
        assert.equal(format.render(60000 - step + 1, true).current.text, minute)
    }
    assert.deepEqual(compileFormat('D HH:mm:ss.SS').render(86399991, true).current, {
        remaining: 86399991, totalSeconds: 86400, running: true, text: '1 00:00:00.00',
        days: 1, hours: 0, minutes: 0, seconds: 0, milliseconds: 0,
    })
    assert.equal(compileFormat('s.SSS').render(1234, true).current.text, '1.234')
})

test('CountDown 原样文字和小数秒直接更新，数位跨进位保留独立标识', () => {
    const { render } = compileFormat('[H:mm:ss] m:ss.SS[ s]')
    const { parts, current } = render(59910, true)
    assert.deepEqual(parts.map(({ key, ...rest }) => rest), [
        { text: 'H:mm:ss ' }, { text: '0', value: 0, digits: 1 }, { text: ':' },
        { text: '59', value: 59, digits: 2 }, { text: '.' }, { text: '91' }, { text: ' s' },
    ])
    assert.equal(current.text, parts.map(part => part.text).join(''))
    const keys = parts.map(part => part.key)
    assert.equal(new Set(keys).size, keys.length)
    assert.deepEqual(render(60000, true).parts.map(part => part.key), keys)
    assert.deepEqual(render(6000000, true).parts.map(part => part.key), keys)
})

test('CountDown 连续小数秒复用未变的时间段，跨分钟不改写旧快照', () => {
    const { render } = compileFormat('HH:mm:ss.SS 秒')
    const a = render(60040, true)
    const b = render(60020, true)
    const c = render(59980, true)
    for (const [index, part] of a.parts.entries()) {
        if (part.key !== 'S') assert.equal(b.parts[index], part)
        if (!['m', 's', 'S'].includes(part.key)) assert.equal(c.parts[index], part)
    }
    for (const [snapshot, text] of [[a, '00:01:00.04 秒'], [b, '00:01:00.02 秒'], [c, '00:00:59.98 秒']]) {
        assert.equal(snapshot.current.text, text)
        assert.equal(snapshot.parts.map(part => part.text).join(''), text)
    }
})

test('CountDown 非法格式整体回退，非正、越界及非有限时长直接归零', () => {
    for (const format of [null, 1, '', '剩余', '[ss]', 'HHH', 'HH:ss', 'ss:mm', 's s', 'ss[', 's]', 'ss[abc', 'ssX', 'S', 'm.S', 's.SSSS']) {
        const { step, render } = compileFormat(format)
        assert.equal(step, 1000)
        assert.equal(render(61001, true).current.text, '00:01:02')
    }
    const { render } = compileFormat()
    for (const value of [null, undefined, NaN, Infinity, -Infinity, Number.MAX_VALUE, -1, -0, 0]) {
        assert.deepEqual(render(value, true).current, {
            remaining: 0, totalSeconds: 0, running: false, text: '00:00:00',
            days: 0, hours: 0, minutes: 0, seconds: 0, milliseconds: 0,
        })
    }
})
