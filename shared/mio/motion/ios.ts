import {
	attachMotionMorph, setMotionMorph, retargetMotionMorph, detachMotionMorph,
	prepareMotionNode, playMotion, stopMotion,
	attachMotionGradient, setMotionGradient, detachMotionGradient,
	listenMotionDrags, bindMotionDrag, setMotionDrag,
	attachMotionFollow, syncMotionFollow,
	listenMotionScenes, attachMotionPan, attachMotionScene, updateMotionScene, readMotionScene
} from '@/uni_modules/mio-native-motion'
import { createBridge } from './bridge'

export const ios = createBridge({
	attachMotionMorph, setMotionMorph, retargetMotionMorph, detachMotionMorph,
	prepareMotionNode, playMotion, stopMotion,
	attachMotionGradient, setMotionGradient, detachMotionGradient,
	listenMotionDrags, bindMotionDrag, setMotionDrag,
	attachMotionFollow, syncMotionFollow,
	listenMotionScenes, attachMotionPan, attachMotionScene, updateMotionScene, readMotionScene
})
