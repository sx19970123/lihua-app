import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import test from 'node:test'
import { layout, needsOverflow } from './overflow-rules.mjs'

const root = new URL('../../', import.meta.url)

// 只检查调用页 view 的静态样式，保留滚动视口和组件内部的裁剪。
function checkPage(path, failures) {
    const { template, overflow } = layout(path)
    function visit(node, parents) {
        if (needsOverflow(node)) {
            for (const view of parents) {
                if (overflow(view) !== 'visible') {
                    failures.add(path + ':' + view.loc.start.line + ' 的 view 未允许第 ' + node.loc.start.line + ' 行的 ' + node.tag + ' 溢出')
                }
            }
        }
        if (node.tag === 'view') parents = [...parents, node]
        for (const child of node.children ?? []) visit(child, parents)
    }
    visit(template, [])
}

test('Demo 中弹性控件、角标和浮层的外层 view 允许越界绘制', () => {
    const failures = new Set()
    for (const dir of ['pages/component', 'pages/index', 'pages/laboratory']) {
        for (const name of readdirSync(new URL(dir, root), { recursive: true })) {
            if (name.endsWith('.uvue')) checkPage(dir + '/' + name, failures)
        }
    }
    assert.deepEqual([...failures], [])
})
