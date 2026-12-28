import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { createApp, ref } from 'vue'

// 在临时目录运行实际构建脚本，避免覆盖开发者正在使用的 dist。
test('完整包和独立 Motion 直接输出 uni_modules，共用同一份引擎和原生插件', async t => {
    const dir = mkdtempSync(join(tmpdir(), 'mio-package-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const root = new URL('../../', import.meta.url)
    for (const path of [
        'scripts/build-mio.mjs', 'scripts/mio-components.json', 'scripts/mio-package.json', 'scripts/motion-package.json',
        'shared/mio', 'styles/mio', 'utils/mio',
        ...readdirSync(new URL('components/', root)).filter(id => id.startsWith('mio-')).map(id => 'components/' + id),
        ...readdirSync(new URL('uni_modules/', root)).filter(id => id.startsWith('mio-native-')).map(id => 'uni_modules/' + id)
    ]) cpSync(new URL(path, root), join(dir, path), { recursive: true })

    // 校验命令不落盘，两条构建命令各自只写自己的目标。
    const run = (...args) => execFileSync(process.execPath, ['scripts/build-mio.mjs', ...args], { cwd: dir })
    const dist = join(dir, 'dist')
    run('--check')
    assert.equal(existsSync(dist), false)
    run('--motion')
    assert.deepEqual(readdirSync(dist), ['motion'])
    run()
    for (const name of ['mio', 'motion']) assert.deepEqual(readdirSync(join(dist, name)), ['uni_modules'])

    const ui = join(dist, 'mio/uni_modules')
    const engine = join(dist, 'motion/uni_modules')
    // 以实际发布的元数据为准检查模块依赖。
    const pkg = id => JSON.parse(readFileSync(join(ui, id, 'package.json'), 'utf8'))
    assert.equal(pkg('mio-ui').displayName, 'Mio UI')
    assert.equal(pkg('mio-motion').displayName, 'Mio Motion')
    assert.ok(pkg('mio-ui').uni_modules.dependencies.includes('mio-motion'))
    assert.deepEqual(pkg('mio-motion').uni_modules.dependencies, ['mio-native-motion'])
    assert.deepEqual(readdirSync(engine).sort(), ['mio-motion', 'mio-native-motion'])
    for (const id of readdirSync(ui)) {
        for (const dep of pkg(id).uni_modules.dependencies ?? []) assert.ok(existsSync(join(ui, dep, 'package.json')), dep)
    }
    for (const file of readdirSync(engine, { recursive: true, withFileTypes: true })) {
        if (!file.isFile()) continue
        const src = join(file.parentPath, file.name)
        assert.deepEqual(readFileSync(src), readFileSync(join(ui, relative(engine, src))), src)
    }

    await t.test('从包根安装插件，按需读取同一作用域', async t => {
        const entry = pathToFileURL(realpathSync(join(ui, 'mio-ui')) + '/')
        // 只为临时包补齐 TS 扩展名和宿主 Vue，其他运行时依赖必须来自包内。
        const hooks = registerHooks({
            resolve(id, context, next) {
                if (!context.parentURL?.startsWith(entry.href)) return next(id, context)
                if (id === 'vue') return next(id, { ...context, parentURL: import.meta.url })
                const url = new URL(id + '.ts', context.parentURL)
                assert.ok(url.href.startsWith(entry.href), id)
                return next(url.href, context)
            }
        })
        t.after(() => hooks.deregister())
        const api = await import(new URL('index.ts', entry))
        const pager = await import(new URL('shared/pager-link.ts', entry))
        assert.equal(api.usePagerLink, pager.usePagerLink)
        assert.notEqual(api.usePagerLink(), api.usePagerLink())
        assert.equal(api.publishPager, undefined)
        const readers = await import(new URL('shared/config/use-config.ts', entry))
        assert.equal(api.useMioComponentConfig, readers.useMioComponentConfig)
        const options = ref({ size: 'small' })
        const app = createApp({}).use(api.createMio(options))
        const config = app.runWithContext(readers.useMioConfig)
        assert.equal(config.get('size'), 'small')
        options.value = { size: 'large' }
        assert.equal(config.get('size'), 'large')
    })
})
