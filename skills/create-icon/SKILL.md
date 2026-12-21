---
name: create-icon
description: 为 Mio UI 新增、修改或评审内置图标时使用。涵盖 GPT 绘制 SVG、增量导出字体、扫描光学偏移、生成字典和验收。仅在页面引用已有图标时无需运行。
---

# Mio 内置图标维护

从仓库根目录运行。先查 `components/mio-icon/glyphs.ts` 和实际调用，已有字形能传达相同动作时直接复用。新增或修改图标时完成下面整条流程。遵循 [Mio 图标对齐规范](../mio-design/references/icon.md)。

## 1. GPT 绘制提示词

将需求填入下列模板。由当前代理直接编写可编辑的 SVG 源码。模板同样可交给下一个负责绘制的 GPT。

> 为 Mio UI 绘制「{名称}」，表示「{动作或状态}」，用于「{组件、字号和背景}」。先看 docs/icon-design 下的 circle.svg、search.svg、chevron-right.svg 和语义最接近的图标。说明采用的主体轮廓和需要避免的歧义。按小写短横线命名，输出同名 SVG。
>
> 采用 24 × 24 画布，中心 (12, 12)。使用单色、等粗 2 单位线条、圆头、圆角连接和简洁的几何轮廓。主体外缘通常落在 2～22 之间，圆形主体参考半径 8 的 circle。细长箭头沿用同族留白，镜像对保持轮廓和轴线对应。16px 下仍能辨认核心动作，优先删减装饰，避免相邻笔画粘连。实心态沿用线框版的外轮廓。不要预先按重心移动源稿。
>
> 直接使用下面的 SVG 外壳。子元素只用 path、circle、rect，圆角矩形使用 rx。将变换写入坐标，不用分组、外部资源、文字、滤镜、渐变或局部样式。完成后按 create-icon 的流程导出、扫描和验证，报告自动偏移值和未测平台。

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <!-- 在这里绘制主体 -->
</svg>
```

母稿保存到 `docs/icon-design/<name>.svg`。实心态以 `-filled` 结尾，根节点改为 `fill="currentColor"`。已有 refresh 的 1.7 描边和 180° 变换为历史例外。

## 2. 增量导出与全量扫描

首次使用或清理 node_modules 后，若 Python 3 环境缺依赖，在项目内安装。依赖仅用于开发，不随 Mio UI 分发。

```sh
python3 -m pip install --target node_modules/.mio-icons -r scripts/icons/requirements.txt
npm run icons
```

[生成器](../../scripts/icons/build.py)以已发布 TTF、Unicode JSON 和[上次扫描](../../docs/icon-design/measurements.json)为基线。保留这些文件。新增图标按名称排序，从已用最大码位之后追加，保留 U+E900 起的旧码位。只重新导出内容变化的 SVG，将描边转为闭合轮廓并保留镂空。改名、删除和变更旧码位需要单独迁移。

每次全量核对 cmap 和字体度量，生成 `glyphs.ts`（编码和左留白）、`measurements.json`（母稿指纹和重心偏移）、`optical-preview.html`和 `optical-offsets.ts`。生成文件随母稿一起提交，不手改。字体缓存导致设备显示旧字形时核对内部字体名与 CSS 声明。

## 3. 自动应用与复测

全部内置字形自动写入 [偏移字典](../../components/mio-icon/optical-offsets.ts)，默认启用，无阈值或人工挑选。合并 TTF 填充轮廓后计算面积重心 (Cx, Cy)。每 em 和字宽为 1200，上升部 960、下降部 -240、行间距 0。X = (600 − Cx) / 1200，Y = (Cy − 360) / 1200。正值向右、向下。任意一轴非零时应用位移。保留字体默认行高。

在[本地对照页](../../docs/icon-design/optical-preview.html)或 [Icon 示例](../../pages/component/icon.uvue)切换原始和自动修正，检查 16、18、20、24px 下的轮廓、镂空和裁切。用圆圈作参照，在 Button 示例对照纯图标、图文按钮和加载替换。发现异常时检查母稿、字体度量、容器和行盒，修正源头后重新生成。旧 preview.png 仅保留为历史快照。

## 4. 交付检查

```sh
npm run icons:check
npm run icons:test
npm run mio:test
npm run mio:check
```

检查旧码位和未改字形，说明实际验证环境及未覆盖项。若修改生成算法，另用临时副本验证导出效果。首次上线或切换渲染路径时检查 iOS、Android、鸿蒙、Web 和微信小程序的实际字号、基线、旋转及字体加载。
