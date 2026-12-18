// node --test scripts/test-harmony-pow.mjs
// 用 Node SHA-256 和可控的任务队列验证鸿蒙分片及调度。原生 API 和线程仍需在鸿蒙验证。
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'

const root = new URL('../', import.meta.url)
const harmony = 'uni_modules/lihua-pow/utssdk/app-harmony/'
const cryptoFramework = {
    createMd(algorithm) {
        const hash = createHash(algorithm)
        return {
            updateSync: input => hash.update(input.data),
            digestSync: () => ({ data: hash.digest() })
        }
    }
}

// 只替换模块依赖和 ArkTS 装饰器，执行实际求解代码。
function load(file, imports, names) {
    const source = readFileSync(new URL(file, root), 'utf8')
        .replace(/^import .*$/gm, '').replace(/^@Concurrent$/m, '').replace(/^export /gm, '')
    const factory = new Function(...Object.keys(imports), stripTypeScriptTypes(source) + '\nreturn { ' + names + ' }')
    return factory(...Object.values(imports))
}

function setup(execute = async (fn, ...args) => fn(...args), supported = true) {
    const worker = load(harmony + 'PowMiner.ets', {
        taskpool: { execute }, cryptoFramework, canIUse: () => supported, console: { warn() {} }
    }, 'mineSliceHarmony, mineSliceInBackground')
    const plugin = load(harmony + 'index.uts', worker, 'mineSlice, mineSliceAsync, prepareEngine, engineName')
    const js = load('components/captcha/pow/sha256.ts', {}, 'prngHex, mineSlice')
    const fallback = []
    const { solvePow } = load('components/captcha/pow/index.ts', {
        ...plugin, prngHex: js.prngHex,
        mineSliceJs(salt, target, start, tries) {
            fallback.push([start, tries])
            return js.mineSlice(salt, target, start, tries)
        }
    }, 'solvePow')
    return { plugin, solvePow, fallback }
}

test('鸿蒙分片按十进制进位，兼容半字节前缀和大于 32 位的 nonce', () => {
    const { plugin } = setup()
    assert.equal(plugin.engineName(), 'native')
    const salt = 'a09f'
    for (const nonce of [0, 9, 10, 100, 1000, 2147483648, 4294967296, Number.MAX_SAFE_INTEGER]) {
        const hash = createHash('sha256').update(salt + nonce).digest('hex')
        const start = Math.max(0, nonce - 2)
        for (const width of [3, 7, 8]) {
            const target = hash.slice(0, width)
            assert.equal(plugin.mineSlice(salt, target, start, nonce - start), -1)
            assert.equal(plugin.mineSlice(salt, target, start, nonce - start + 1), nonce)
        }
    }
    assert.equal(plugin.mineSlice(salt, '123456789', 0, 1), -2)
})

test('整片交给 TaskPool，跨片命中后进度只报告一次', async () => {
    const tasks = []
    const { solvePow, fallback } = setup(async (fn, ...args) => {
        tasks.push(args.slice(2))
        return fn(...args)
    })
    const progress = []
    const handle = solvePow('sample', [4, 16, 1], (...args) => progress.push(args))
    assert.equal(await handle.result, '67708')
    assert.deepEqual(tasks, [[0, 50000], [50000, 50000]])
    assert.deepEqual(progress, [[1, 1]])
    assert.deepEqual(fallback, [])
})

test('后台任务失败从当前分片起点重试，缺少摘要能力时从头回退', async () => {
    const { solvePow, fallback } = setup(async (fn, ...args) => {
        if (args[2] === 50000) throw new Error('TaskPool unavailable')
        return fn(...args)
    })
    assert.equal(await solvePow('sample', [4, 16, 1]).result, '67708')
    assert.deepEqual(fallback[0], [50000, 1024])
    const unavailable = setup(undefined, false)
    assert.equal(await unavailable.solvePow('sample', [4, 16, 1]).result, '67708')
    assert.deepEqual(unavailable.fallback[0], [0, 1024])
})

test('取消不等后台任务完成，迟到结果不会触发进度或续片', async () => {
    const started = Promise.withResolvers()
    const pending = Promise.withResolvers()
    let tasks = 0
    const { solvePow } = setup(() => {
        tasks++
        started.resolve()
        return pending.promise
    })
    const handle = solvePow('sample', [4, 16, 2], () => assert.fail('取消后触发进度'))
    await started.promise
    handle.cancel()
    assert.equal(await handle.result, '')
    pending.resolve(-1)
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(tasks, 1)
})
