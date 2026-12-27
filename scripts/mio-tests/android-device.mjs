// 使用本地 SDK 和随机包名运行原生对照。测试包与临时签名只保留到本次测试结束。
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const home = homedir()
export const root = fileURLToPath(new URL('../../', import.meta.url))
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
export function extension(pattern, suffix) {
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

/** prepare 在临时目录准备 Kotlin 源码，assets 与测试 APK 同步销毁。 */
export async function runAndroidTest({ suite, activity, assets, prepare, minSdk = 23, screenshot }) {
    const device = adb('get-serialno')
    if (adb('get-state') !== 'device') throw Error('请选择一台已授权的 Android 设备')
    console.log('Android ' + adb('shell', 'getprop', 'ro.build.version.release') + ' · ' + device + ' · ' + platform)

    if (Number(adb('shell', 'getprop', 'ro.build.version.sdk')) < minSdk) throw Error('测试需要 Android API ' + minSdk + '+')
    const dir = mkdtempSync(join(tmpdir(), 'mio-' + suite + '-'))
    const run = (file, ...args) => execFileSync(file, args, { cwd: dir, stdio: 'inherit', env })
    const id = 'io.mio.' + suite + '.test' + randomBytes(8).toString('hex')
    let installed = false
    try {
        mkdirSync(join(dir, 'assets'))
        mkdirSync(join(dir, 'dex'))
        const sources = prepare(dir)
        for (const [name, data] of Object.entries(assets)) writeFileSync(join(dir, 'assets', name + '.json'), JSON.stringify(data))
        writeFileSync(join(dir, 'AndroidManifest.xml'), `<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="${id}">
        <uses-sdk android:minSdkVersion="${minSdk}" android:targetSdkVersion="35"/>
        <application android:debuggable="true" android:label="Mio ${suite} Tests">
            <activity android:name="${activity}" android:exported="true" />
        </application>
</manifest>`)
        run(join(kotlin, 'bin/kotlinc'), '-no-reflect', '-cp', android,
            ...sources, join(root, 'scripts/mio-tests', suite + '-android.kt'), '-d', 'tests.jar')
        run(join(tools, 'd8'), '--min-api', String(minSdk), '--lib', android, '--output', 'dex',
            'tests.jar', join(kotlin, 'lib/kotlin-stdlib.jar'))
        run(join(tools, 'aapt2'), 'link', '-I', android, '-A', 'assets', '-o', 'tests.apk', '--manifest', 'AndroidManifest.xml')
        run('zip', '-qj', 'tests.apk', ...readdirSync(join(dir, 'dex')).filter(f => f.endsWith('.dex')).map(f => 'dex/' + f))
        run(join(tools, 'zipalign'), '-f', '4', 'tests.apk', 'aligned.apk')
        run('keytool', '-genkeypair', '-keyalg', 'RSA', '-keystore', 'test.jks', '-alias', suite,
            '-dname', 'CN=Mio Tests', '-validity', '1', '-storepass', 'android', '-keypass', 'android')
        run(join(tools, 'apksigner'), 'sign', '--ks', 'test.jks', '--ks-pass', 'pass:android', 'aligned.apk')
        const result = adb('install', join(dir, 'aligned.apk'))
        if (!result.includes('Success')) throw Error(result)
        installed = true
        adb('shell', 'am', 'start', '-W', '-n', id + '/' + activity)
        for (let attempt = 0; ; attempt++) {
            const report = adb('shell', 'run-as', id, 'sh', '-c', "'if test -f files/result; then cat files/result; fi'")
            if (report.startsWith('PASS ')) {
                if (screenshot) {
                    const shot = execFileSync(join(sdk, 'platform-tools/adb'),
                        ['-s', device, 'exec-out', 'run-as', id, 'cat', 'files/hold.png'], { env, timeout: 60000, maxBuffer: 16777216 })
                    if (shot.toString('ascii', 1, 4) !== 'PNG') throw Error('未能读取按压截图')
                    writeFileSync(screenshot, shot)
                }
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
}
