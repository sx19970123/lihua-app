/**
 * POW 工作量证明求解调度：lihua-pow 按平台选择引擎（Android、iOS、鸿蒙原生 / Web wasm / 微信纯 JS）
 * 取消后不再提交分片，忽略在途结果，result 以空串收场。
 */
import { mineSlice, mineSliceAsync, prepareEngine } from '@/uni_modules/lihua-pow'
import { mineSlice as mineSliceJs, prngHex } from './sha256'

// 客户端单次验证码的题数保护上限；tianai 1.5.6 默认 4 题。
const MAX_CHALLENGES = 1024

// 挖矿进度回调
type PowProgress = (solved : number, total : number) => void

// 求解句柄：result 为解串（nonce 以 "-" 连接），取消后以空串 resolve
type PowHandle = {
	result : Promise<string>,
	cancel : () => void
}

/**
 * 求解 POW
 * @param token 验证码 id
 * @param powParam POW 参数 [difficulty, saltLen, num]
 */
export const solvePow = (token : string, powParam : number[], onProgress ?: PowProgress) : PowHandle => {
	if (!Array.isArray(powParam) || powParam.length !== 3) {
		throw new Error('验证码 POW 配置格式错误')
	}
	const [difficulty, saltLen, num] = powParam
	// 各端共同支持至多 32 位目标。单块引擎的消息最多 55 字节，至少留一位给 nonce。
	if (!Number.isSafeInteger(difficulty) || difficulty < 1 || difficulty > 8 ||
		!Number.isSafeInteger(saltLen) || saltLen < 1 || saltLen > 54 ||
		!Number.isSafeInteger(num) || num < 1 || num > MAX_CHALLENGES) {
		throw new Error('验证码 POW 参数超出支持范围')
	}

	// 逐题派生，避免按后端题数预分配。每片都须落在单块引擎与 JS 安全整数的共同范围内。
	const maxNonce = Math.min(Number.MAX_SAFE_INTEGER, 10 ** (55 - saltLen) - 1)
	let cancelled = false
	let cancelWait = () => {}
	const cancel = () => {
		cancelled = true
		cancelWait()
	}

	const run = async () : Promise<string> => {
		// 引擎准备期间也允许关闭验证码。
		const accelerated = await Promise.race([prepareEngine(), new Promise<void>(resolve => { cancelWait = resolve })])
		if (cancelled) return ''

		let useJsFallback = false
		const channel = typeof MessageChannel !== 'undefined' ? new MessageChannel() : undefined
		let timer : ReturnType<typeof setTimeout> | undefined
		const solutions : number[] = []
		try {
			for (let index = 1; index <= num; index++) {
				const salt = prngHex(token + index, saltLen)
				const target = prngHex(token + index + 'd', difficulty)
				let nonce = 0
				while (!cancelled) {
					// 纯 JS 在主线程同步计算，缩短每片以便及时响应取消。
					const sliceTries = accelerated && !useJsFallback ? 50000 : 1024
					const tries = Math.min(sliceTries, maxNonce - nonce + 1)
					const found = await new Promise<number>((resolve, reject) => {
						cancelWait = () => resolve(-1)
						if (!useJsFallback && mineSliceAsync(salt, target, nonce, tries, resolve)) return

						const sliceSync = () => {
							if (cancelled) return
							try {
								const mine = useJsFallback ? mineSliceJs : mineSlice
								resolve(mine(salt, target, nonce, tries))
							} catch (err) {
								reject(err)
							}
						}
						if (channel) {
							channel.port1.onmessage = sliceSync
							channel.port2.postMessage(0)
						} else {
							timer = setTimeout(sliceSync, 0)
						}
					})
					if (cancelled) return ''
					// 后台任务失败时从本片起点重试，本轮后续题目也使用 JS。
					if (found === -3 && !useJsFallback) {
						useJsFallback = true
						continue
					}
					if (found === -1) {
						if (tries > maxNonce - nonce) throw new Error('验证码 POW 计算范围已耗尽')
						nonce += tries
						continue
					}
					if (!Number.isSafeInteger(found) || found < nonce || found - nonce >= tries) {
						throw new Error(found === -2 ? '当前引擎不支持该验证码参数' : '验证码 POW 计算结果异常')
					}
					solutions.push(found)
					onProgress?.(index, num)
					break
				}
				if (cancelled) return ''
			}
			return solutions.join('-')
		} finally {
			if (timer !== undefined) clearTimeout(timer)
			channel?.port1.close()
			channel?.port2.close()
			cancelWait = () => {}
		}
	}
	return { result: run(), cancel }
}
