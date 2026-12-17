import {
	prepareMotionNode, playMotion, stopMotion,
	listenMotionDrags, bindMotionDrag, setMotionDrag
} from '@/uni_modules/mio-native-motion'
import { createBridge } from './bridge'

export const ios = createBridge({
	prepareMotionNode, playMotion, stopMotion,
	listenMotionDrags, bindMotionDrag, setMotionDrag
})
