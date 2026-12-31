import { MAX_SOURCE } from '../svg/model'

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** 微信与 App 的 image 共用 base64 地址。复用已读的内容，静态网络图无需再下载一次。 */
export function imageUrl(source: string) {
	const bytes = encodeURIComponent(source).replace(/%([a-f\d]{2})/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
	const result: string[] = []
	for (let i = 0; i < bytes.length; i += 3) {
		const n = (bytes.charCodeAt(i) << 16) | (bytes.charCodeAt(i + 1) << 8) | bytes.charCodeAt(i + 2)
		result.push(alphabet[n >> 18] + alphabet[(n >> 12) & 63] +
			(i + 1 < bytes.length ? alphabet[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? alphabet[n & 63] : '='))
	}
	return 'data:image/svg+xml;base64,' + result.join('')
}

/** 对 data URL 解码后同样检查 XML 与时间轴，避免让各端 image 自行起播。 */
function decodeUrl(src: string) {
	const comma = src.indexOf(',')
	if (comma < 0 || src.length > MAX_SOURCE * 9) throw new Error('SVG 地址无效或过长')
	const body = src.slice(comma + 1)
	if (!/;base64$/i.test(src.slice(0, comma))) return decodeURIComponent(body)
	const data = body.replace(/\s/g, '').replace(/={1,2}$/, '')
	if (data.length % 4 === 1 || data.length > MAX_SOURCE * 4) throw new Error('SVG Base64 数据无效或过长')
	const bytes: string[] = []
	let n = 0, bits = 0
	for (const c of data) {
		const digit = alphabet.indexOf(c)
		if (digit < 0) throw new Error('无效的 SVG Base64 数据')
		n = (n << 6) | digit
		bits += 6
		if (bits < 8) continue
		bits -= 8
		bytes.push('%' + ((n >> bits) & 255).toString(16).padStart(2, '0'))
	}
	return decodeURIComponent(bytes.join(''))
}

/** 脚本层读取 UTF-8，包内资源与网络地址分流。所有回调都受换源和卸载保护。 */
export function readSource(src: string, loaded: (value: string) => void, failed: (reason: unknown) => void) {
	let closed = false
	let abort: (() => void) | undefined
	/** 只交付一次。平台回调可能迟于取消请求。 */
	function done(value: unknown) {
		if (closed) return
		closed = true
		abort = undefined
		if (typeof value === 'string') loaded(value)
		else failed(new Error('SVG 内容不是 UTF-8 文本'))
	}
	/** 保留平台返回的失败原因。 */
	function fail(reason: unknown) {
		if (closed) return
		closed = true
		abort = undefined
		failed(reason)
	}

	try {
		if (src.startsWith('<')) done(src)
		else if (/^data:image\/svg\+xml(?:;|,)/i.test(src)) done(decodeUrl(src))
		// #ifdef APP || MP-WEIXIN
		else if (!/^https?:\/\//i.test(src)) {
			// 5.41 的 App 文件管理器校验编码名称，微信也支持 utf-8。
			uni.getFileSystemManager().readFile({ filePath: src, encoding: 'utf-8', success: res => done(res.data), fail })
		}
		// #endif
		else {
			const task = uni.request({
				url: src, method: 'GET', responseType: 'text', dataType: 'text',
				success: res => {
					if (res.statusCode >= 200 && res.statusCode < 300) done(res.data)
					else fail(new Error('读取 SVG 失败，HTTP ' + res.statusCode))
				},
				fail
			})
			if (!closed) abort = () => task.abort()
		}
	} catch (reason) { fail(reason) }
	return () => {
		if (closed) return
		closed = true
		abort?.()
	}
}
