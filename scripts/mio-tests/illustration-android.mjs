// npm run illustration:test:android -- <adb serial>
import { join } from 'node:path'
import { root, runAndroidTest } from './android-device.mjs'
import { illustrations } from './illustration-fixtures.mjs'

await runAndroidTest({
    suite: 'illustration', activity: 'uts.sdk.modules.mioNativeIllustration.IllustrationTests',
    assets: illustrations, prepare: () => [join(root, 'uni_modules/mio-native-illustration/utssdk/app-android/MioIllustration.kt')]
})
