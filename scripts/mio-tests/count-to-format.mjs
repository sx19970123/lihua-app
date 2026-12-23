import assert from 'node:assert/strict'
import test from 'node:test'
import { mioSource } from './runtime.mjs'

const { decimalPlaces, formatNumber, splitNumber } = await import(mioSource('components/mio-count-to/core/format.ts'))

test('CountTo 自动精度展开科学计数法，保留小数且不补多余的零', () => {
    assert.equal(decimalPlaces(1.25e-7), 9)
    assert.equal(decimalPlaces(1.25e22), 0)
    assert.equal(formatNumber(1.25e-7), '0.000000125')
    assert.equal(formatNumber(-1.25e22, { precision: 2 }), '-12500000000000000000000.00')
    assert.equal(formatNumber(-27.125), '-27.125')
    assert.equal(formatNumber(42), '42')
})

test('CountTo 十进制四舍五入支持连续进位、补位和负零消除', () => {
    const money = { precision: 2, separator: ',' }
    assert.equal(formatNumber(1.005, money), '1.01')
    assert.equal(formatNumber(-999.995, money), '-1,000.00')
    assert.equal(formatNumber(-0.005, money), '-0.01')
    assert.equal(formatNumber(-0.004, money), '0.00')
    assert.equal(formatNumber(-0), '0')
    assert.equal(formatNumber(9.5, { precision: 0, minDigits: 2 }), '10')
    assert.equal(formatNumber(7, { minDigits: 2 }), '07')
    assert.equal(formatNumber(-1.25, { minDigits: 4, separator: ',' }), '-0,001.25')
})

test('CountTo 先舍入再去小数尾零，保留整数零和补位，空分隔符不产生空列', () => {
    const style = { precision: 3, minDigits: 4, trimTrailingZeros: true, separator: '.', decimalSeparator: ',' }
    assert.equal(formatNumber(12.5, style), '0.012,5')
    assert.equal(formatNumber(-0.0001, style), '0.000')
    assert.equal(formatNumber(999.9995, style), '1.000')
    assert.equal(formatNumber(1000.0101, style), '1.000,01')
    assert.equal(formatNumber(12.5, { ...style, trimTrailingZeros: false }), '0.012,500')
    assert.deepEqual(splitNumber(1.05, { decimalSeparator: '' }), [
        { key: 'i0', char: '1' }, { key: 'f1', char: '0' }, { key: 'f2', char: '5' }
    ])
    assert.equal(splitNumber(12, style).some(p => p.key === 'point'), false)
})

test('CountTo 数位以小数点对齐，千分位与小数点同字符时仍有独立标识', () => {
    assert.deepEqual(splitNumber(-1234.5, { precision: 2, separator: '.' }), [
        { key: 'sign', char: '-' },
        { key: 'i3', char: '1' },
        { key: 's3', char: '.' },
        { key: 'i2', char: '2' },
        { key: 'i1', char: '3' },
        { key: 'i0', char: '4' },
        { key: 'point', char: '.' },
        { key: 'f1', char: '5' },
        { key: 'f2', char: '0' },
    ])
    assert.deepEqual(splitNumber(9.5), [
        { key: 'i0', char: '9' },
        { key: 'point', char: '.' },
        { key: 'f1', char: '5' },
    ])
})

test('CountTo 数值渐变与逐位滚动输出一致，多字符分隔符按原文显示', () => {
    assert.equal(formatNumber(1234567, { separator: '$&' }), '1$&234$&567')
    for (const value of [-99999.995, -0.09, 0, 9, 1000.1, 1e-8, 1.09e25, Number.MAX_VALUE]) {
        for (const options of [{}, { precision: 2, minDigits: 6, separator: '$&', decimalSeparator: '点' },
            { separator: '.' }, { precision: 3, trimTrailingZeros: true, decimalSeparator: '::' }, { decimalSeparator: '' }]) {
            const columns = splitNumber(value, options)
            assert.equal(columns.map(p => p.char).join(''), formatNumber(value, options))
            assert.equal(new Set(columns.map(p => p.key)).size, columns.length)
        }
    }
})

test('CountTo 非有限输入、异常位数和极小值不会生成无界的补位', () => {
    for (const value of [Infinity, -Infinity, NaN]) {
        assert.equal(decimalPlaces(value), 0)
        assert.equal(formatNumber(value), '0')
    }
    assert.equal(formatNumber(2.75, { precision: NaN, minDigits: Infinity }), '2.75')
    assert.equal(formatNumber(2.75, { precision: -1, minDigits: -2 }), '3')
    assert.equal(formatNumber(2.75, { precision: 1.5, minDigits: 3.5 }), '002.8')
    assert.equal(formatNumber(0, { precision: 1e30, minDigits: 1e30 }), '0'.repeat(32) + '.' + '0'.repeat(20))
    assert.equal(formatNumber(-Number.MIN_VALUE), '0.' + '0'.repeat(20))
})
