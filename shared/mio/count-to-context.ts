import type { InjectionKey, Ref } from 'vue'

/** 倒计时校准或步进器直接赋值时，内部数字同步落位。 */
export const COUNT_TO_INSTANT_KEY: InjectionKey<Readonly<Ref<boolean>>> = Symbol('mio-count-to-instant')

/** 长按首档尚无上一段播放，由步进器在改值时告知内部读数。 */
export const COUNT_TO_REPEAT_KEY: InjectionKey<() => boolean> = Symbol('mio-count-to-repeat')
