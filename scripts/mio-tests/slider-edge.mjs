import assert from 'node:assert/strict'
import test from 'node:test'
import { mioSource } from './runtime.mjs'

const { damp, rubber } = await import(mioSource('utils/mio/damping.ts'))
const { createEdgeRelease } = await import(mioSource('shared/mio/motion/gesture/elastic.ts'))

test('越界阻尼省略上限时保留线性结果，指定上限时两端对称且逐渐变硬', () => {
    for (const raw of [-200, -0, 0, 20, 1e6]) assert.equal(damp(raw, 0.3), raw * 0.3)
    const offsets = [0, 10, 20, 30, 1e6].map(raw => {
        const offset = damp(raw, 0.4, 8)
        assert.equal(offset, rubber(raw, 8, 0.4))
        if (raw > 0) assert.equal(damp(-raw, 0.4, 8), -offset)
        return offset
    })
    assert.ok(offsets[1] > 0 && offsets[4] < 8 && offsets[4] > 7.99)
    assert.ok(offsets[2] - offsets[1] > offsets[3] - offsets[2])
    assert.equal(damp(-12, 0.4, 0), 0)
    assert.equal(damp(12, 0, 8), 0)
})

test('端点释放承接当前形变和速度，零形变带外向速度时仍会产生一次撞击', () => {
    for (const [offset, velocity] of [[0, 240], [3, 90], [3, -50]]) {
        const sample = createEdgeRelease(offset, velocity, 8)
        assert.equal(sample(0), offset)
        const speed = (sample(0.001) - offset) * 1e6
        assert.ok(Math.abs(speed - velocity) < 0.01)
        if (velocity > 0) assert.ok(sample(8) > offset)
        const firstFrame = sample(16)
        assert.ok(sample(220) > 0)
        assert.equal(sample(330), 0)
        assert.equal(sample(16), firstFrame)
    }
})

test('极端速度和上限处的释放不会反向弹跳，向内松手始终单调归零', () => {
    for (const offset of [0, 1, 5, 7.99, 8, 12]) {
        for (const velocity of [-1e6, -18, 0, 45, 1e6]) {
            const sample = createEdgeRelease(offset, velocity, 8)
            let last = Math.min(offset, 8)
            let returning = velocity <= 0 || offset >= 8
            assert.equal(sample(0), last)
            for (let ms = 1; ms <= 330; ms++) {
                const x = sample(ms)
                assert.ok(x >= 0 && x <= 8)
                if (returning) assert.ok(x <= last)
                if (x < last) returning = true
                last = x
            }
            assert.equal(last, 0)
            assert.equal(sample(1000), 0)
        }
    }
})

test('无效上限、非有限输入和过期时间不会产生非法位移', () => {
    for (const invalid of [NaN, Infinity, -Infinity]) {
        assert.equal(damp(10, 0.4, invalid), 0)
        assert.equal(damp(invalid, 0.4, 8), 0)
        assert.equal(damp(10, invalid, 8), 0)
        assert.equal(createEdgeRelease(4, 50, invalid)(10), 0)
        assert.equal(createEdgeRelease(invalid, 50, 8)(10), 0)
        assert.equal(createEdgeRelease(4, invalid, 8)(10), createEdgeRelease(4, 0, 8)(10))
        assert.equal(createEdgeRelease(4, 50, 8)(invalid), 0)
    }
    assert.equal(createEdgeRelease(4, 50, 0)(0), 0)
    assert.equal(createEdgeRelease(4, 50, 8)(-1), 4)
})
