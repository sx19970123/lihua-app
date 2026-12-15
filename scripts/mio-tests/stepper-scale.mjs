import assert from 'node:assert/strict'
import test from 'node:test'
import { mioSource } from './runtime.mjs'

const { createStepperScale, stepperText } = await import(mioSource('components/mio-stepper/core/scale.ts'))

test('Stepper 默认从零开始，非法步长回退为 1，范围颠倒时停在起点', () => {
    for (const invalid of [undefined, NaN, Infinity, -Infinity]) {
        const scale = createStepperScale({ min: invalid, max: invalid, step: invalid })
        assert.equal(scale.min, 0)
        assert.equal(scale.max, Number.MAX_SAFE_INTEGER)
        assert.equal(scale.step, 1)
        assert.equal(scale.snap(invalid), 0)
        assert.equal(scale.move(0, -1), 0)
        assert.equal(scale.move(0, 1), 1)
        assert.equal(scale.move(scale.max, -1), scale.max - 1)
    }
    for (const step of [0, -0.5]) {
        const scale = createStepperScale({ min: 2, max: 1, step })
        assert.equal(scale.step, 1)
        assert.equal(scale.max, 2)
        assert.equal(scale.snap(-1), 2)
        assert.equal(scale.move(2, 1), 2)
        assert.equal(scale.move(2, -1), 2)
    }
})

test('Stepper 依据起点及步长保留小数，连续增减跨过零点也能原路返回', () => {
    const scale = createStepperScale({ min: -0.9, step: 0.3 })
    let value = scale.min
    for (let i = 1; i <= 1000; i++) {
        value = scale.move(value, 1)
        assert.equal(value, (i * 3 - 9) / 10)
    }
    for (let i = 999; i >= 0; i--) {
        value = scale.move(value, -1)
        assert.equal(value, (i * 3 - 9) / 10)
    }
    const offset = createStepperScale({ min: 0.025, step: 0.1 })
    assert.equal(offset.snap(0.1 + 0.2), 0.325)
    assert.equal(offset.move(0.325, -1), 0.225)
})

test('Stepper 正负数的半步均向上对齐，默认上限不影响临界点精度', () => {
    const { snap } = createStepperScale({ min: -1.1, step: 0.2 })
    for (let i = -5; i <= 5; i++) {
        const midpoint = i / 5
        assert.equal(snap(midpoint - 1e-12), (i * 2 - 1) / 10)
        assert.equal(snap(midpoint), (i * 2 + 1) / 10)
        assert.equal(snap(midpoint + 1e-12), (i * 2 + 1) / 10)
    }
    const tiny = createStepperScale({ min: 1.25e-7, step: 2.5e-8 })
    assert.equal(tiny.snap(1.375e-7), 1.5e-7)
    assert.equal(tiny.move(1.5e-7, -1), 1.25e-7)
    assert.equal(tiny.move(1.5e-7, 1), 1.75e-7)
    const large = createStepperScale({ min: 1e8, step: 0.1 })
    assert.equal(large.snap(100000000.35), 100000000.4)
    assert.equal(large.snap(100000000.34999), 100000000.3)
})

test('Stepper 末段不足一步时按实际中点吸附，最大值与上一档可双向切换', () => {
    for (const [step, max, last, midpoint] of [
        [0.3, 1, 0.9, 0.95], [0.3, 0.85, 0.6, 0.725], [2, 0.5, 0, 0.25], [0.1, 0.3, 0.2, 0.25]
    ]) {
        const { snap, move } = createStepperScale({ max, step })
        assert.equal(snap(midpoint - 1e-10), last)
        assert.equal(snap(midpoint), max)
        assert.equal(snap(midpoint + 1e-10), max)
        assert.equal(move(last, 1), max)
        assert.equal(move(max, 1), max)
        assert.equal(move(max, -1), last)
    }
})

test('Stepper 上限的浮点尾差不会产生额外档位，点按和输入都停在同一上限', () => {
    const upper = 0.1 + 0.2
    const scale = createStepperScale({ step: 0.1, max: upper })
    assert.equal(scale.max, 0.3)
    assert.equal(scale.snap(upper), 0.3)
    assert.equal(scale.parse('0.3', 0.2), scale.max)
    assert.equal(scale.move(0.2, 1), scale.max)
    assert.equal(scale.move(0.3, 1), scale.max)
    assert.equal(scale.move(upper, -1), 0.2)
    assert.equal(stepperText(scale.max, scale.step), '0.3')
})

test('Stepper 用校正后的起点和步长计算精度，正负端点都不越过原始范围', () => {
    const boundary = 0.1 + 0.2
    const positive = createStepperScale({ min: boundary, step: 0.3 - 0.2 })
    assert.equal(positive.precision, 1)
    assert.equal(positive.step, 0.1)
    assert.equal(positive.move(boundary, 1), 0.4)
    assert.equal(positive.move(0.4, -1), boundary)
    assert.equal(stepperText(positive.min, positive.step), '0.3')
    assert.equal(positive.parse('0.3', 0.4), boundary)
    const negative = createStepperScale({ min: -0.9, max: -boundary, step: boundary })
    assert.equal(negative.precision, 1)
    assert.equal(negative.step, 0.3)
    assert.equal(negative.move(-0.6, 1), -boundary)
    assert.equal(negative.move(-boundary, -1), -0.6)
    assert.equal(stepperText(negative.max, negative.step), '-0.3')
    const crossing = createStepperScale({ min: -boundary, step: boundary })
    assert.equal(crossing.move(-boundary, 1), 0)
    assert.equal(crossing.move(0, 1), 0.3)
})

test('Stepper 保留真实短末段、高精度步长和科学计数法表示的微小刻度', () => {
    for (const upper of [0.300000000001, 0.300000000000001, 0.3123456789012345]) {
        const scale = createStepperScale({ step: 0.1, max: upper })
        assert.equal(scale.move(0.3, 1), upper)
        assert.equal(scale.move(upper, -1), 0.3)
        assert.equal(stepperText(upper, scale.step), String(upper))
    }
    const fine = createStepperScale({ min: 0.3, step: 1e-16, max: 0.3000000000000001 })
    assert.equal(fine.move(0.3, 1), 0.3000000000000001)
    assert.equal(fine.move(fine.max, -1), 0.3)
    assert.equal(stepperText(fine.max, fine.step), '0.3000000000000001')
    const step = 1.234567890123456e-8
    const tiny = createStepperScale({ step })
    assert.equal(tiny.step, step)
    assert.equal(tiny.move(0, 1), step)
    assert.equal(stepperText(step, tiny.step), '0.00000001234567890123456')
})

test('Stepper 编辑提交接受有符号十进制和首尾空白，越界限幅，非法文本恢复已确认值', () => {
    const { parse } = createStepperScale({ min: -2, max: 1.1, step: 0.25 })
    for (const [text, expected] of [
        ['-20', -2], ['99', 1.1], ['  +1. ', 1], ['-.125', 0], ['.37', 0.25], ['0.375', 0.5], ['-0', 0]
    ]) assert.equal(parse(text, 0.75), expected)
    for (const text of ['', '  ', '+', '-', '.', '-.', '1.2.3', '2 人', '1 0', '0x10', '1e2', 'NaN', 'Infinity', '9'.repeat(400)]) {
        assert.equal(parse(text, 0.75), 0.75)
    }
})

test('Stepper 极端步长和超出安全整数的档位仍返回有限且不越界的数值', () => {
    for (const step of [Number.MIN_VALUE, 1e-120, 0.1, Number.MAX_VALUE]) {
        const { min, max, snap, move } = createStepperScale({ step })
        for (const value of [0, step, 1, max - 1, max, Number.MAX_VALUE]) {
            const current = snap(value)
            assert.ok(current >= min && current <= max)
            const previous = move(current, -1)
            const next = move(current, 1)
            assert.ok(previous >= min && previous <= current)
            assert.ok(next <= max && next >= current)
        }
    }
    const smallest = createStepperScale({ step: Number.MIN_VALUE })
    assert.equal(smallest.snap(Number.MIN_VALUE), Number.MIN_VALUE)
})
