---
name: create-icon
description: 为 lihua-app 新增、修改或审查通用 UI 图标。用于维护 SVG 母稿、lihua 字体和 Unicode 映射，以及验证 uni-app x 上的小尺寸显示与对齐。
---

# 创建和维护通用图标

## 先确认用途

- 扫描使用场景和现有字形。优先复用含义一致的图标，补充当前界面需要的动作、导航或状态图标。以实际用法决定名称，例如 `chevron-right` 表示进入或展开，`eye-off` 表示密码处于隐藏状态。
- 图标统一通过 `app-icon` 使用。按钮用 `icon` 属性，确有自定义内容时用 `#icon` 插槽。默认库 `lihua` 使用项目自有字形。项目或下游应用可通过自定义 `family` 增补图标。

## 绘制源稿

- 在 `docs/icon-design/` 中添加同名的可编辑 SVG，文件名用小写短横线。以同目录的 `circle.svg`、`search.svg` 和 `chevron-right.svg` 对照现有风格。
- 使用 `viewBox="0 0 24 24"`、单色 `currentColor`、2 单位描边和圆形线帽及连接。检查描边外缘与画布边缘之间的留白。对称图标以 `(12, 12)` 为中心，不对称图标按小尺寸下的视觉平衡调整源稿。
- 运行时资产直接放在 `components/app-icon/assets/`。SVG 母稿与预览图随设计目录维护。

## 导出与接入

1. 导出 TTF 时把描边转换为闭合轮廓，保留图标内部的镂空。沿用已验证的字体度量：每 em 1200 单位，每个图标的 advance width 为 1200，上升部 960，下降部 240（有符号字段为 `-240`），行间距 0。24 单位画布对应完整字体行盒。变更这些度量会影响整套图标，需要单独回归。
2. 保留已发布图标名和 Unicode 编码。新增字形从 `lihua-ui-icons.unicode.json` 的未占用私用区码位追加。用同一次导出生成 `components/app-icon/assets/lihua-ui-icons.ttf`、相邻的 `lihua-ui-icons.unicode.json`，以及 `components/app-icon/glyphs.ts` 的 `lihuaGlyphs`。校验 TTF 的 `cmap`、JSON 和 TS 中每个名称与编码都一致。
   内置库从 `U+E900` 起分配码位，避开旧版手机的私用区 emoji 编码。若字体更新后只在部分设备出现旧字形或缺字，检查是否仍在复用旧字体内部名称，并同步核对 CSS 的字体声明。
3. 按需迁移调用方，保持原有动作和文字语义。`pages/component/icon.uvue` 从 `lihuaGlyphs` 读取图标目录。

## 验收对齐

- 用导出的 TTF 渲染一张 16、18、20px 的预览，核对新增字形有完整轮廓、镂空清楚、没有裁切。修改字形后同步更新 `docs/icon-design/preview.png`。
- 在 `pages/component/button.uvue` 的小号、默认、大号示例上检查纯图标和图标加文字。对照对称的圆圈识别基线问题，再检查放大镜、箭头等不对称字形。验收结论注明实际测试的平台。
- `app-icon` 保留字体的默认行高，调用方通过 `size` 设置字号。多个字形同时偏移时先检查字体度量和行盒裁切，个别图标偏移时修正 SVG 源稿。对齐修正落在字体或源稿上，避免使用 `top`、`translateY` 等逐端位移补偿。
