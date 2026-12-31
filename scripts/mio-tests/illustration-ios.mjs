// npm run illustration:test:ios -- <已启动模拟器的 UDID>
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { illustrations } from './illustration-fixtures.mjs'

const device = process.argv[2]
assert(device && /^(?:booted|[A-Fa-f0-9-]{36})$/.test(device), '请指定已启动的模拟器 UDID 或 booted')
const native = fileURLToPath(new URL('../../uni_modules/mio-native-illustration/utssdk/app-ios', import.meta.url))
const folder = mkdtempSync(join(tmpdir(), 'mio-illustration-'))
const app = join(folder, 'IllustrationTests.app')
const id = 'dev.mio.illustration.tests.' + randomUUID().toLowerCase()
const run = (...args) => execFileSync('xcrun', args, { encoding: 'utf8', timeout: 60000 }).trim()
let installed = false
try {
    mkdirSync(app)
    for (const [name, movie] of Object.entries(illustrations)) writeFileSync(join(app, name + '.json'), JSON.stringify(movie))
    writeFileSync(join(app, 'Info.plist'), '<plist version="1.0"><dict>' +
        '<key>CFBundleIdentifier</key><string>' + id + '</string>' +
        '<key>CFBundleName</key><string>IllustrationTests</string><key>CFBundleExecutable</key><string>IllustrationTests</string>' +
        '<key>CFBundleVersion</key><string>1</string><key>CFBundlePackageType</key><string>APPL</string>' +
        '<key>MinimumOSVersion</key><string>15.0</string><key>UILaunchScreen</key><dict/>' +
        '<key>UIApplicationSceneManifest</key><dict><key>UISceneConfigurations</key><dict>' +
        '<key>UIWindowSceneSessionRoleApplication</key><array><dict><key>UISceneDelegateClassName</key>' +
        '<string>IllustrationScene</string></dict></array></dict></dict></dict></plist>')
    const arch = process.arch === 'arm64' ? 'arm64' : 'x86_64'
    run('--sdk', 'iphonesimulator', 'swiftc', '-parse-as-library', '-swift-version', '5', '-module-cache-path', join(folder, 'cache'),
        '-sdk', run('--sdk', 'iphonesimulator', '--show-sdk-path'), '-target', arch + '-apple-ios15.0-simulator',
        ...readdirSync(native).filter(n => n.endsWith('.swift')).map(n => join(native, n)),
        fileURLToPath(new URL('illustration-ios.swift', import.meta.url)), '-o', join(app, 'IllustrationTests'))
    execFileSync('codesign', ['--force', '--sign', '-', app])
    run('simctl', 'install', device, app)
    installed = true
    const output = run('simctl', 'launch', '--console-pty', device, id)
    console.log(output)
    assert.match(output, /MIO_ILLUSTRATION_OK/)
} finally {
    try { if (installed) run('simctl', 'uninstall', device, id) }
    finally { rmSync(folder, { recursive: true, force: true }) }
}
