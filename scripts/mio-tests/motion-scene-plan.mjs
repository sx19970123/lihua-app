// 只需 Swift 工具链。直接从 TypeScript 生成计划和预期值，防止两个实现各自通过却彼此偏离。
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tracks, scenes } from './motion-fixtures.mjs'

const folder = mkdtempSync(join(tmpdir(), 'mio-plan-'))
const root = fileURLToPath(new URL('../../', import.meta.url))
try {
    const write = (name, data) => {
        const path = join(folder, name + '.json')
        writeFileSync(path, JSON.stringify(data))
        return path
    }
    const binary = join(folder, 'scene')
    execFileSync('swiftc', ['-swift-version', '5', 'uni_modules/mio-native-motion/utssdk/app-ios/MotionScenePlan.swift',
        'scripts/mio-tests/motion-scene-plan.swift', '-o', binary], { stdio: 'inherit', cwd: root })
    execFileSync(binary, [write('tracks', tracks), write('scenes', scenes)], { stdio: 'inherit' })
    console.log([...tracks, ...scenes].reduce((n, x) => n + x.samples.length, 0) + ' 个采样点全部一致')
} finally {
    rmSync(folder, { recursive: true, force: true })
}
