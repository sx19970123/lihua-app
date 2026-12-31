import { readFileSync } from 'node:fs'
import { mioSource } from './runtime.mjs'

export const core = 'components/mio-illustration/core/'
export const { compileSvg } = await import(mioSource(core + 'svg/compile.ts'))
export const svgFile = name => readFileSync(new URL('../../pages/component/static/illustration/' + name + '.svg', import.meta.url), 'utf8')
export const inline = content => '<svg viewBox="0 0 100 60">' + content + '</svg>'
export const shapes = inline('<g transform="translate(50 30)"><rect x="-25" y="-15" width="50" height="30" rx="8" fill="#5265EA">' +
    '<animateTransform attributeName="transform" type="rotate" from="0" to="180" dur="1s" fill="freeze"/></rect>' +
    '<circle r="10" fill="#06AB91" opacity="0"><animate attributeName="opacity" to="1" dur="1s" fill="freeze"/></circle></g>')

// 让各原生执行层读取真实编译器的输出，避免测试与插件各自维护一份帧格式。
export const illustrations = {
    done: compileSvg(svgFile('done')), security: compileSvg(svgFile('security')), shapes: compileSvg(shapes)
}
