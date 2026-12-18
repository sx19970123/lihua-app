import { taskpool } from '@kit.ArkTS'
import { cryptoFramework } from '@kit.CryptoArchitectureKit'

// 整片只跨线程一次。输入是盐的 ASCII 字符和 nonce 的十进制数字。
@Concurrent
export function mineSliceHarmony(saltHex: string, targetHex: string, start: number, maxTries: number): number {
    if (targetHex.length < 1 || targetHex.length > 8) return -2
    const target = parseInt(targetHex, 16)
    const shift = 32 - targetHex.length * 4
    const saltLen = saltHex.length
    const first = saltHex + start.toString()
    const input: cryptoFramework.DataBlob = { data: new Uint8Array(first.length) }
    for (let i = 0; i < first.length; i++) {
        input.data[i] = first.charCodeAt(i)
    }

    if (canIUse('SystemCapability.Security.CryptoFramework.MessageDigest')) {
        try {
            for (let i = 0; i < maxTries; i++) {
                // 每个候选值使用独立的摘要上下文，只复用输入缓冲区。
                const md = cryptoFramework.createMd('SHA256')
                md.updateSync(input)
                const hash = md.digestSync().data
                const prefix = (hash[0] << 24) | (hash[1] << 16) | (hash[2] << 8) | hash[3]
                if ((prefix >>> shift) === target) return start + i

                // 原地十进制进位，仅在 9 → 10 等位数变化时扩容。
                let pos = input.data.length - 1
                while (pos >= saltLen && input.data[pos] === 57) {
                    input.data[pos--] = 48
                }
                if (pos >= saltLen) {
                    input.data[pos]++
                } else {
                    const next = new Uint8Array(input.data.length + 1)
                    next.set(input.data)
                    next[saltLen] = 49
                    next[next.length - 1] = 48
                    input.data = next
                }
            }
            return -1
        } catch (err) {
            console.warn('POW 原生摘要计算失败', err)
        }
    }
    return -3
}

export async function mineSliceInBackground(saltHex: string, targetHex: string, start: number, maxTries: number): Promise<number> {
    try {
        return await taskpool.execute(mineSliceHarmony, saltHex, targetHex, start, maxTries) as number
    } catch (err) {
        console.warn('POW 后台任务失败', err)
        return -3
    }
}
