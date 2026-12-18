// npm run motion:test:android -- <adb serial>。使用本地 SDK，临时签名和随机测试包，不替换业务 App。
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { tracks, scenes } from './motion-fixtures.mjs'

const home = homedir()
const root = fileURLToPath(new URL('../../', import.meta.url))
const source = join(root, 'uni_modules/mio-native-motion/utssdk/app-android')
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(home, 'Library/Android/sdk')
function latest(path, match) {
    if (!existsSync(path)) return
    return readdirSync(path).filter(name => match.test(name))
        .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0]
}
const platform = latest(join(sdk, 'platforms'), /^android-\d+$/)
const version = latest(join(sdk, 'build-tools'), /^\d+\.\d+\.\d+$/)
if (!version || !platform || +platform.slice(8) < 35) throw Error('请设置 ANDROID_HOME，安装 API 35+ 和 Build Tools')
const tools = join(sdk, 'build-tools', version)
const android = join(sdk, 'platforms', platform, 'android.jar')
const env = { ...process.env }
function extension(pattern, suffix) {
    for (const dist of ['.hbuilderv', '.hbuilderv-alpha']) {
        const dir = join(home, dist, 'extensions')
        const match = latest(dir, pattern)
        if (match && existsSync(join(dir, match, suffix))) return join(dir, match, suffix)
    }
}
const kotlin = env.KOTLIN_HOME || extension(/^dcloud\.uts-development-android-/, 'resources/uniapp-runextension/kotlinc')
if (!kotlin) throw Error('请设置 KOTLIN_HOME 或安装 HBuilderV Android 插件')
const java = env.JAVA_HOME || extension(/^dcloud\.amazon-corretto-/, 'resources/amazon-corretto')
if (java) {
    env.JAVA_HOME = java
    env.PATH = join(java, 'bin') + delimiter + env.PATH
}
const serial = process.argv[2] || env.ANDROID_SERIAL
const adb = (...args) => execFileSync(join(sdk, 'platform-tools/adb'), [...(serial ? ['-s', serial] : []), ...args],
    { encoding: 'utf8', env, timeout: 60000 }).trim()
const device = adb('get-serialno')
if (adb('get-state') !== 'device') throw Error('请选择一台已授权的 Android 设备')
console.log('Android ' + adb('shell', 'getprop', 'ro.build.version.release') + ' · ' + device + ' · ' + platform)

const dir = mkdtempSync(join(tmpdir(), 'mio-motion-'))
const run = (file, ...args) => execFileSync(file, args, { cwd: dir, stdio: 'inherit', env })
const id = 'io.mio.motion.test' + randomBytes(8).toString('hex')
const activity = 'uts.sdk.modules.mioNativeMotion.MotionTests'
let installed = false
try {
    mkdirSync(join(dir, 'assets'))
    mkdirSync(join(dir, 'dex'))
    writeFileSync(join(dir, 'assets/tracks.json'), JSON.stringify(tracks))
    writeFileSync(join(dir, 'assets/scenes.json'), JSON.stringify(scenes))
    writeFileSync(join(dir, 'AndroidManifest.xml'), `<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="${id}">
    <uses-sdk android:minSdkVersion="23" android:targetSdkVersion="35"/>
    <application android:debuggable="true" android:label="Mio Motion Tests">
        <activity android:name="${activity}" android:exported="true" />
    </application>
</manifest>`)
    run(join(kotlin, 'bin/kotlinc'), '-no-reflect', '-cp', android,
        ...readdirSync(source).filter(f => f.endsWith('.kt')).map(f => join(source, f)),
        join(root, 'scripts/mio-tests/motion-android.kt'), '-d', 'tests.jar')
    run(join(tools, 'd8'), '--min-api', '23', '--lib', android, '--output', 'dex',
        'tests.jar', join(kotlin, 'lib/kotlin-stdlib.jar'))
    run(join(tools, 'aapt2'), 'link', '-I', android, '-A', 'assets', '-o', 'tests.apk', '--manifest', 'AndroidManifest.xml')
    run('zip', '-qj', 'tests.apk', ...readdirSync(join(dir, 'dex')).filter(f => f.endsWith('.dex')).map(f => 'dex/' + f))
    run(join(tools, 'zipalign'), '-f', '4', 'tests.apk', 'aligned.apk')
    run('keytool', '-genkeypair', '-keyalg', 'RSA', '-keystore', 'test.jks', '-alias', 'motion',
        '-dname', 'CN=Motion Tests', '-validity', '1', '-storepass', 'android', '-keypass', 'android')
    run(join(tools, 'apksigner'), 'sign', '--ks', 'test.jks', '--ks-pass', 'pass:android', 'aligned.apk')
    const result = adb('install', join(dir, 'aligned.apk'))
    if (!result.includes('Success')) throw Error(result)
    installed = true
    adb('shell', 'am', 'start', '-W', '-n', id + '/' + activity)
    for (let attempt = 0; ; attempt++) {
        const report = adb('shell', 'run-as', id, 'sh', '-c', "'if test -f files/result; then cat files/result; fi'")
        if (report.startsWith('PASS ')) {
            console.log(report)
            break
        }
        if (report || attempt === 90) throw Error(report || '等待测试报告超时，请检查手机是否已解锁及 adb logcat')
        await wait(300)
    }
} finally {
    try { if (installed) adb('uninstall', id) }
    finally { rmSync(dir, { recursive: true, force: true }) }
}
