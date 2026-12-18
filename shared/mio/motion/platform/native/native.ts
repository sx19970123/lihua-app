import {
	attachMotionMorph, setMotionMorph, retargetMotionMorph, detachMotionMorph,
	prepareMotionNode, playMotion, stopMotion,
	attachMotionGradient, setMotionGradient, detachMotionGradient,
	listenMotionDrags, bindMotionDrag, setMotionDrag,
	attachMotionFollow, syncMotionFollow,
	listenMotionScenes, attachMotionPan, attachMotionScene, updateMotionScene, readMotionScene
} from '@/uni_modules/mio-native-motion'
import { createBridge } from './bridge'

import type { NativePath } from '../../types'

let path: NativePath = 'ios'
// #ifdef APP-ANDROID
path = 'android'
// #endif
// #ifdef APP-HARMONY
path = 'harmony'
// #endif

export const nativeMotion = createBridge({
	attachMotionMorph, setMotionMorph, retargetMotionMorph, detachMotionMorph,
	prepareMotionNode, playMotion, stopMotion,
	attachMotionGradient, setMotionGradient, detachMotionGradient,
	listenMotionDrags, bindMotionDrag, setMotionDrag,
	attachMotionFollow, syncMotionFollow,
	listenMotionScenes, attachMotionPan, attachMotionScene, updateMotionScene, readMotionScene
}, path)
