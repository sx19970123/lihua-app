// node 22.18+。仅发布登记过的组件，避免把其他窗口正在开发的目录带进产物。
import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const root = fileURLToPath(new URL('../', import.meta.url))
const modules = join(root, 'uni_modules')
const alias = '@/uni_modules/'
const readJson = path => JSON.parse(readFileSync(path, 'utf8'))
const names = readJson(join(root, 'scripts/mio-components.json'))
const metadata = readJson(join(root, 'scripts/mio-package.json'))
const motion = readJson(join(root, 'scripts/motion-package.json'))
const motionPlugins = motion.uni_modules.dependencies
assert(metadata.uni_modules.dependencies.includes(motion.id), 'Mio UI 缺少 Motion 依赖')
// 交付清单未包含对应组件时不带入专属插件。
const plugins = metadata.uni_modules.dependencies.filter(id => {
    if (id === motion.id) return false
    if (id === 'mio-native-menu') return names.includes('mio-button-menu') || names.includes('mio-context-menu')
    if (id === 'mio-native-illustration') return names.includes('mio-illustration')
    return true
})
const checkOnly = process.argv.includes('--check')
const motionOnly = process.argv.includes('--motion')

assert(names.length, '组件清单为空')
assert.equal(names.length, new Set(names).size, '组件清单中存在重复条目')
assert.equal(plugins.length, new Set(plugins).size, '原生插件清单中存在重复条目')
for (const id of [...plugins, ...motionPlugins]) {
    assert.match(id, /^mio-native-[a-z0-9-]+$/)
    const plugin = readJson(join(modules, id, 'package.json'))
    assert.equal(plugin.id, id, '插件名与目录不一致')
    for (const dep of plugin.uni_modules?.dependencies ?? []) {
        const declared = motionPlugins.includes(id) ? motionPlugins : plugins
        if (dep.startsWith('mio-native-')) assert(declared.includes(dep), id + ' 缺失原生依赖 ' + dep)
    }
}
for (const name of [...names, ...plugins]) assert.match(name, /^mio-[a-z0-9]+(?:-[a-z0-9]+)*$/)

// 左侧是开发目录，右侧是交付包中相对于 uni_modules 的路径。只收集已登记的组件。
const sources = [
    ...names.map(name => ['components/' + name, 'mio-ui/components/' + name]),
    ['shared/mio', 'mio-ui/shared'],
    ['styles/mio', 'mio-ui/styles'],
    ['utils/mio', 'mio-ui/utils'],
    ...plugins.map(id => ['uni_modules/' + id, id]),
]
const motionSource = ['shared/mio/motion', motion.id]
const motionSources = [
    motionSource,
    ...motionPlugins.map(id => ['uni_modules/' + id, id]),
]
// 微信 WXS 除了由 script src 引入，还会通过 require 引用其他 WXS。
const moduleFile = /\.(?:uvue|ts|scss|wxs)$/
const imports = /(?:<(?:style|script)\b[^>]*\bsrc\s*=\s*|\bfrom\s+|(?:^|\s)@?import\s*\(?\s*|\b(?:url|require)\(\s*)['"]([^'"\r\n]+)['"]/gm

// Motion 源码按职责分目录，发布时保留原有的模块和 WXS 路径。文件与引用使用同一套映射。
function publishedPath(path, mappings, source = path) {
    const mapping = mappings.find(([dir]) => path === dir || path.startsWith(dir + '/'))
    assert(mapping, source + ' 引用了未登记的依赖 ' + path)
    const [dir, dest] = mapping
    if (dest === motion.id && path !== dir) {
        // 先校验完整源码路径，避免移除目录后同名文件掩盖错误引用。
        if (source !== path) {
            const target = posix.extname(path) ? path : path + '.ts'
            assert(existsSync(join(root, target)), source + ' 缺少 Motion 依赖 ' + path)
        }
        return dest + '/' + posix.basename(path)
    }
    return dest + path.slice(dir.length)
}

// 同时处理别名和相对路径。组件与共享代码在交付包内的相对层级可能不同。
function publishImports(text, source, file, mappings) {
    return text.replace(imports, (match, request) => {
        const relative = request.startsWith('.')
        if (!relative && !request.startsWith('@/')) return match
        const path = relative ? posix.join(posix.dirname(source), request) : posix.normalize(request.slice(2))
        const target = publishedPath(path, mappings, source)
        let next = relative ? posix.relative(posix.dirname(file), target) : alias + target
        if (relative && !next.startsWith('.')) next = './' + next
        return match.replace(request, next)
    })
}

// 独立引擎和 UI 使用同一套路径映射，UI 只带入发布清单需要的插件。
function collect(standalone) {
    const files = new Map()
    // 先匹配具体的 Motion 入口，再匹配 UI 的 shared/mio，避免生成两份引擎。
    const mappings = standalone ? motionSources : [motionSource, ...sources]
    function visit(sourceDir) {
        for (const entry of readdirSync(join(root, sourceDir), { withFileTypes: true })) {
            if (entry.name.startsWith('.')) continue
            const source = sourceDir + '/' + entry.name
            if (source === motionSource[0]) continue
            if (entry.isDirectory()) {
                visit(source)
                continue
            }
            const file = publishedPath(source, mappings)
            assert(!files.has(file), source + ' 与其他文件的发布路径冲突 ' + file)
            assert(entry.isFile(), '禁止打包外部链接 ' + file)
            const data = readFileSync(join(root, source))
            if (file.endsWith('.ttf')) files.set(file, data)
            else {
                assert.match(file, /\.(?:uvue|ts|wxs|scss|json|uts|kt|ets|swift|md)$/)
                const text = data.toString().replace(/\r\n/g, '\n')
                files.set(file, moduleFile.test(file) ? publishImports(text, source, file, mappings) : text)
            }
        }
    }
    for (const [source] of standalone ? motionSources : sources) visit(source)
    // 公共 API 只转发一次，按需导入与包入口共享同一个注入键。
    if (!standalone) files.set('mio-ui/index.ts', "export * from './shared/config/index'\n" +
        "export { usePagerLink, type MioPagerLink } from './shared/pager-link'\n")
    const pkg = structuredClone(standalone ? motion : metadata)
    pkg.uni_modules.dependencies = standalone ? [...motionPlugins] : [motion.id, ...plugins]
    files.set(pkg.id + '/package.json', JSON.stringify(pkg, null, 2) + '\n')
    return files
}

// 仅从产物解析依赖，防止宿主工程掩盖包内缺失的文件。
function verify(files, standalone) {
    const errors = []
    for (const file of ['index.ts', 'gradient.ts', 'gradient-css.ts', 'web.ts', 'pointer.ts', 'contact.ts', 'follow.ts',
        'axis-input.ts', 'number-track.ts', 'number-follower.ts', 'elastic.ts', 'native.ts', 'native-tracks.ts', 'bridge.ts',
        'morph.ts', 'morph-plan.ts', 'morph-field.ts', 'morph-paint.ts', 'morph-canvas.ts',
        'weixin.ts', 'weixin-drag.ts', 'motion-drag.wxs', 'web-scene.ts', 'pan.ts', 'weixin-pan.ts', 'motion-pan.wxs']) {
        assert(files.has('mio-motion/' + file), '缺少 Motion 文件 ' + file)
    }
    assert(!files.has('mio-ui/shared/motion/index.ts'), 'UI 不应内嵌第二份 Motion')
    if (!standalone) {
        for (const file of ['index.ts', 'shared/config/index.ts', 'shared/config/create-mio.ts', 'shared/config/use-config.ts']) {
            assert(files.has('mio-ui/' + file), '缺少配置入口 ' + file)
        }
    }
    for (const file of ['index.uts', 'MaskOverlay.ets']) {
        assert.equal(files.has('mio-native-mask/utssdk/app-harmony/' + file), !standalone, file + ' 鸿蒙遮罩插件依赖错误')
    }
    for (const file of ['index.uts', 'drawable.uts']) {
        assert.equal(files.has('mio-native-ripple/utssdk/app-android/' + file), !standalone, file + ' Android 涟漪插件依赖错误')
    }
    // Swift 模块导入不会经过 TS/UTS 路径校验，单独核对系统菜单与图标插件。
    const menus = !standalone && plugins.includes('mio-native-menu')
    for (const file of ['index.uts', 'MioButtonMenu.swift', 'MioContextMenu.swift', 'MioMenuSnapshot.swift', 'MioMenuActions.swift']) {
        assert.equal(files.has('mio-native-menu/utssdk/app-ios/' + file), menus, file + ' iOS 菜单插件依赖错误')
    }
    if (menus) assert(files.has('mio-native-icon/utssdk/app-ios/MioNativeIcon.swift'), 'iOS 菜单缺少图标插件')
    const illustration = !standalone && names.includes('mio-illustration')
    for (const file of ['interface.uts', 'app-ios/index.uts', 'app-ios/MioIllustration.swift', 'app-ios/IllustrationDrawing.swift',
        'app-android/index.uts', 'app-android/MioIllustration.kt', 'app-harmony/index.uts', 'app-harmony/MioIllustration.ets',
        'app-harmony/IllustrationDrawing.ets']) {
        assert.equal(files.has('mio-native-illustration/utssdk/' + file), illustration, file + ' 插画插件依赖错误')
    }
    for (const file of ['index.uts', 'AndroidMotion.kt', 'MotionContact.kt', 'MotionDisplay.kt', 'MotionDrag.kt',
        'MotionFollow.kt', 'MotionGlyph.kt', 'MotionGradient.kt', 'MotionMorph.kt', 'MotionPan.kt', 'MotionPlan.kt',
        'MotionPlayback.kt', 'MotionScene.kt', 'MotionTrack.kt']) {
        assert(files.has('mio-native-motion/utssdk/app-android/' + file), 'Android Motion 插件缺少 ' + file)
    }
    for (const file of ['index.uts', 'HarmonyMotion.ets', 'MotionClock.ets', 'MotionDrag.ets', 'MotionField.ets',
        'MotionFollow.ets', 'MotionGlyph.ets', 'MotionGradient.ets', 'MotionMorph.ets', 'MotionOutput.ets',
        'MotionPan.ets', 'MotionPlan.ets', 'MotionPlayback.ets', 'MotionScene.ets', 'MotionSession.ets',
        'MotionSurface.ets', 'MotionTouch.ets', 'MotionTrack.ets']) {
        assert(files.has('mio-native-motion/utssdk/app-harmony/' + file), '鸿蒙 Motion 插件缺少 ' + file)
    }
    assert(files.has('mio-native-motion/utssdk/app-ios/index.uts'), '缺少 iOS Motion 插件入口')
    assert(files.has('mio-native-motion/utssdk/app-ios/MioMotionGradient.swift'), '缺少 iOS Motion 渐变实现')
    for (const file of ['MioMotionMorph.swift', 'MotionGlyphMetal.swift', 'MotionGlyphPlan.swift']) {
        assert(files.has('mio-native-motion/utssdk/app-ios/' + file), 'iOS Motion 插件缺少 ' + file)
    }
    for (const name of standalone ? [] : names) {
        const dir = 'mio-ui/components/' + name
        assert(files.has(dir + '/' + name + '.uvue'), name + ' 缺少同名入口')
        assert(!files.has(dir + '/index.uvue'), name + ' 请移除旧入口')
    }
    for (const [file, text] of files) {
        if (typeof text !== 'string') continue
        // UTS 插件的默认入口和各平台入口相隔一级，ArkTS 内部导入还可省略 .ets。
        if (file.endsWith('.uts') || file.endsWith('.ets')) {
            for (const [, path] of text.matchAll(/\bfrom\s+['"](\.[^'"]+)['"]/g)) {
                const dest = posix.join(posix.dirname(file), path)
                if (!files.has(dest) && !(file.endsWith('.ets') && files.has(dest + '.ets'))) errors.push(file + ' 缺少 ' + path)
            }
        }
        if (!file.startsWith(standalone ? 'mio-motion/' : 'mio-ui/')) continue
        if (/\.(uts|ets|kt|swift)$/.test(file)) errors.push(file + ' 原生代码应放入单独插件')
        if (/<\/?app-[a-z]|--std-|\bSTD_|@mio:/.test(text)) errors.push(file + ' 残留旧命名或版本标记')
        if (!moduleFile.test(file)) continue
        for (const [, request] of text.matchAll(imports)) {
            if (!standalone && (request === 'vue' || request === '@dcloudio/uni-app')) continue
            const target = request.startsWith(alias) ? request.slice(alias.length)
                : request.startsWith('.') ? posix.join(posix.dirname(file), request) : ''
            if (!['', '.ts', '.scss', '/index.ts', '/package.json'].some(ext => files.has(target + ext))) {
                errors.push(file + ' 未解析的依赖 ' + request)
            }
        }
        for (const [, tag] of text.matchAll(/<(mio-[\w-]+)(?=[\s/>])/g)) {
            if (!names.includes(tag)) errors.push(file + ' 未登记的标签 ' + tag)
        }
    }
    assert(!errors.length, errors.join('\n'))
}

// 只重建当前命令对应的 uni_modules，检查模式不写盘。
function output(name, files) {
    if (!checkOnly) {
        const dest = join(root, 'dist', name, 'uni_modules')
        rmSync(dest, { force: true, recursive: true })
        for (const [path, data] of files) {
            const file = join(dest, path)
            mkdirSync(dirname(file), { recursive: true })
            writeFileSync(file, data)
        }
    }
    const label = name === 'motion' ? motion.displayName : metadata.displayName + '，' + names.length + ' 个组件'
    console.log(label + '，' + files.size + ' 个文件')
}

// 先验证 Motion 可独立安装，再将同一份引擎随 UI 交付。
const engine = collect(true)
verify(engine, true)
if (motionOnly || checkOnly) output('motion', engine)
if (!motionOnly || checkOnly) {
    const files = collect(false)
    for (const [path, data] of engine) {
        assert(!files.has(path), '重复打包 ' + path)
        files.set(path, data)
    }
    verify(files, false)
    output('mio', files)
}
