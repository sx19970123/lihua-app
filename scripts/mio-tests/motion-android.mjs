// npm run motion:test:android -- <adb serial>
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { root, runAndroidTest } from './android-device.mjs'
import { tracks, scenes, scrollFixture } from './motion-fixtures.mjs'

const source = join(root, 'uni_modules/mio-native-motion/utssdk/app-android')
await runAndroidTest({
    suite: 'motion', activity: 'uts.sdk.modules.mioNativeMotion.MotionTests',
    assets: { tracks, scenes, scrollFixture },
    prepare: () => readdirSync(source).filter(f => f.endsWith('.kt')).map(f => join(source, f))
})
