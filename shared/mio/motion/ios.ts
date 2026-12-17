import {
	prepareMotionNode, playMotion, stopMotion,
	attachMotionGradient, setMotionGradient, detachMotionGradient,
	listenMotionDrags, bindMotionDrag, setMotionDrag,
	attachMotionFollow, syncMotionFollow,
	listenMotionScenes, attachMotionPan, attachMotionScene, updateMotionScene, readMotionScene
} from '@/uni_modules/mio-native-motion'
import { createBridge } from './bridge'

export const ios = createBridge({
	prepareMotionNode, playMotion, stopMotion,
	attachMotionGradient, setMotionGradient, detachMotionGradient,
	listenMotionDrags, bindMotionDrag, setMotionDrag,
	attachMotionFollow, syncMotionFollow,
	listenMotionScenes, attachMotionPan, attachMotionScene, updateMotionScene, readMotionScene
})
