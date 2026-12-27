# 鸿蒙 App

以下真机记录来自华为畅享 90m Plus，HarmonyOS 7.0.0.130、API 26，HBuilderV 5.38 Alpha，uni-app x Vapor。适配依据是这组环境的对照，其他系统和引擎版本需复核。

百分比 `min-width` 的编译诊断和线段布局见[多端对照](shared.md#app-编译时的百分比最小宽度)。

## 升到 5.41 后 Motion 和 Mask 在 CompileArkTS 失败

2026-12-27，HBuilder V 5.41.2026122701-alpha，Vapor 字节码。制作调试 HAP 时，触点和底栏变量连续报 `10605008`，同轮还有 `10505001`。排查时核对生成工程 `@dcloudio/uni-app-x-vapor-runtime` 的 `Index.d.ets` 和 `Index-declarations.d.ts`。

- [MotionTouch](../../../uni_modules/mio-native-motion/utssdk/app-harmony/MotionTouch.ets) 导入的 `TouchEvent` 在这版声明中解析为 `any`，本地改名仍会影响触点和数组回调。直接导入 `UniTouchEvent` 后，`touches` 和 `changedTouches` 均为 `UniTouch[]`。
- [MaskOverlay](../../../uni_modules/mio-native-mask/utssdk/app-harmony/MaskOverlay.ets) 从 `getNativePage()` 得到的 `IUniNativePage` 未声明 `parentPage`。用 `getUniApp()?.pageManager.findPageById` 按最上层页面的原生 ID 查找，查不到时返回 `-1` 让组件重试。找到后沿用[玻璃栏量测](#遮罩漏掉导航栏和-tabbar或切页后残留)。

**复测。** ArkTS 编译、HAP 打包和签名通过。[手势脚本](../../../scripts/mio-tests/motion-harmony.mjs)覆盖主触点、取消和释放，[遮罩脚本](../../../scripts/mio-tests/mask-harmony.mjs)覆盖弹窗页登记、底栏量测和离页恢复。脚本模拟运行时，5.41 的真机拖动与玻璃栏覆盖范围仍待复测。

## ⑱ 父容器收展或拉伸时布局停滞

**识别。** 普通按住就可能触发。滑块把手可动，轨道却等到拖动才展开、停在半高，或松手直接跳回细线。区间滑块左右拖到头时，把手还在移动，圆头却没跟上，`100` 还可能只显示 `10`。先分开记录目标尺寸、内联样式与节点实际宽高。

**真机对照。**

- 2026-12-18，目标和内联高度已到 28px，实测仍约 4px。去掉 Slider 和 Motion，用定时器改变 24 个普通 `view` 的高度。同帧插入子节点的 6 个样本停在约 14px。将插入和改高度错开一帧，24 个样本均正常。同轮 Android 真机和 iOS 模拟器未观察到该停滞。
- 2026-12-19，用户录屏和真机系统触摸复现了拖动中的变体。从满量程的 100 往回拖，实测高度停在 4.2px 约 150ms，随后跳到 28px。向左越界时另一次停在 8.6px。读数换边会经历一组、两组、再回一组，改 `key` 也会重建节点。`99 → 100`、`10 → 9` 又会增减文字节点。只把按下和松手时的挂载错开仍会漏掉这些变化。

**在组件内处理。** [轨道布局](../../../components/mio-slider/core/platform/track.ts)先挂读数，下一帧开始改尺寸。按住、换边、交叉和回弹期间保持节点数及 `key` 稳定，更新文字和样式。淡出后等轨道回到静止尺寸再卸载，重按或卸载时取消旧回调。手势照常采样，页面沿用原 API。

[滑块模板](../../../components/mio-slider/mio-slider.uvue)只为鸿蒙的模板读数预留换边所需的两组字位，空位清空并设为零宽，刻度避让只计算实际读数。无读数或走独立读数管道时无需占位。其他收展组件按实际内容选择稳定子树，避免照搬字位数或全局延时。

**复测。** 在[正式示例](../../../pages/component/slider.uvue)静止按住、松手、立即重按、切规格和读数开关。区间从 25–75 双向越界，穿过另一颗把手后继续拉、停留再松开，从 0–100 回拖。检查两端包住把手、数字完整、轨道收展有中间尺寸，最后回到所选规格。默认尺寸回拖测到 10 个展开和 19 个收起中间高度，四档速度左右各一次均回到 4px。个别样本仍晚一帧。数据见[滑块真机对照](../../../docs/mio-motion.md#slider-基线与真机对照)。[脚本用例](../../../scripts/mio-tests/slider-motion.mjs)验证节点及目标尺寸，实际布局需在设备上看。

### 只有显示过刷新率的「音量」在松手时跳变

2026-12-19，同机用系统触摸先拖动并松手，等刷新率出现和轨道收稳，再按住把手直到展开，原地松手。第二次没有拖动样本，页面清空刷新率。此时 `v-if` 移除下方的提示行，轨道也在同一轮收起。松手后 196ms 目标已到 4px，实测仍为 28px，205ms 直接到 4px。首次拖动松手可见 20 个中间高度，直接从空提示开始按住会漏测。

**排查范围要包含组件外的相邻节点。** 单独将提示行改为 `v-show`，仍在原时机清空提示，保留节点。5 次复测分别采到 20、20、20、21、20 个不同的中间高度。移除量测后又用真机截图确认收起过程。见 [Slider 示例](../../../pages/component/slider.uvue)、[Motion 对照页](../../../pages/component/motion.uvue)和[模板回归](../../../scripts/mio-tests/motion-lab.mjs)。只处理同时增删节点且能复现停滞的场景，普通页面无需统一替换 `v-if`。

## 遮罩漏掉导航栏和 tabBar，或切页后残留

2026-12-19，同机通过系统触摸复测[遮罩示例](../../../pages/component/mask.uvue)及「我的」tab 页自检。页面内的 fixed 遮罩只能覆盖内容区。标准版由 [UTS 插件](../../../uni_modules/mio-native-mask/utssdk/app-harmony/MaskOverlay.ets)在窗口上分段绘制，避开中间的浮层按钮。更新原生插件后要重建运行包。Lite 只提供页面内遮罩。

- **看实际占位。** 窗口高 802，页顶内容从 80 开始。普通 tabBar 将 `pageBody.bottom` 缩到 724。悬浮玻璃栏下它仍为 802，页面和窗口的底部安全区均为 28。此时从 tabBar 的 FrameNode 量到 282 个物理像素，换算为 94 个逻辑像素，包含拉伸留白。用[同一次量测](../../../components/mio-mask/core/platform/app.ts)把内层底边和原生条带顶边定在 708。切勿把样本高度写死。更换 Vapor 版本时复核原生页面的 tabBar 控制器及节点是否仍可读。
- **看页面隐藏的时机。** 从浮层打开新页时，在 `onPageHide` 后延迟一轮读取页面栈仍可能得到旧页。两条窗口遮罩会留在新页上。鸿蒙在隐藏时立即暂停该页的登记，返回时按原顺序重算。用保留弹层的测试页验证单层、双层往返，检查新页返回按钮可点、回到旧页后原来的暗度和点击顺序都恢复。
- **看触摸归属。** 半进度时顶部与内容区同步。透明层仍拦截点击。第二层不盖底栏时，点底栏只关闭第一层，再点页顶关闭第二层。关闭 `coverTabBar` 后可以切换 tab。见[回归脚本](../../../scripts/mio-tests/mask-harmony.mjs)。分屏窗口裁剪仅做了脚本对照。

## 自绘宿主与上屏判断

2026-12-18 [真机验证](../../../docs/mio-motion.md#鸿蒙真机验证)。普通 `view`、`text` 设置 `:flatten="false"` 后仍取不到可直接写入的 FrameNode。常规变换和透明度继续写 UniElement。`presentation()` 读到的是最近可读的样式，可能滞后。DisplaySync 回调也不能证明该帧已经绘制。

扫光文字、遮罩、斜向渐变和数字融合使用独立的空 `native-view`，完成布局后再绑定，保留静态回退。普通背景只验证了横纵方向。按[绘制宿主示例](../../../docs/mio-motion-api.md#鸿蒙绘制宿主)对照暂停、反向、换字和离页。`npm run motion:test:harmony` 用 Node 测插件逻辑，显示和触摸需要另验。

## 镜像导出局部缺图

同次真机验证中，旋转后逐像素回写镜像会漏画。沿用[裁剪器导出](../../../components/mio-image-cropper/core/export-image.ts)的画布仿射矩阵，同时提交旋转和镜像。用不对称图形检查四角，在正方形和 4∶3 下比对预览与导出方向。Android 共用这段实现，缺图现象只在鸿蒙记录。

## 拖动分段器没有轻震

2026-12-19，同机用系统触摸拖动[间距示例](../../../pages/component/space.uvue)的「间距档位」，从 4 到 20 跨过四档。[分段器](../../../components/mio-segmented/core/segmented-gesture.ts)四次调用[轻震](../../../utils/mio/haptic.ts)。这版 Vapor 的 `uni.vibrateShort` 提交请求后就回调成功，原生 Promise 失败才打印 `[uni-vibrate] harmony startVibration failed`。自检显示成功时也要对照系统日志。

- **返回 `201` 时先查包。** 原包四次都报权限错误，滑块拖到端点也曾出现同一错误。用 `hdc shell bm dump -n <包名>` 核对 `reqPermissions` 和 `reqPermissionStates`。在宿主的 [module.json5](../../../harmony-configs/entry/src/main/module.json5) 中给 `module.requestPermissions` 加上 `ohos.permission.VIBRATE`，重建并安装运行包。它由系统授权，无需弹窗。当前工具链会[整份覆盖模块配置](https://uniapp.dcloud.net.cn/tutorial/harmony/runbuild.html#鸿蒙权限配置指南)，只写权限片段会丢失入口。升级时对照新模板。
- **已授权仍无反馈时查系统设置。** 本机「设置 → 声音和振动 → 系统触感反馈」关闭时，原手势四次返回 `14600101`，系统日志同时出现 `MiscdeviceService: in ShouldIgnoreVibrate`。这个[错误码](https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-vibrator/)泛指设备操作失败，单看它无法确定原因。保持 `usage: 'touch'`，尊重用户设置。

**复测。** 经用户同意打开系统触感反馈后，保持同一运行包，用 `hdc shell 'hidumper -s MiscDeviceService -a "-r"'` 按包名和时间核对增量。间距从 4 慢拖到 20 和反向拖回各记录 4 次 15ms 的 `touch` 振动，点选和同档小幅拖动均为 0 次。[分段器示例](../../../pages/component/segmented.uvue)从「全部」拖到「已读」，横向、纵向各 2 次。[滑块示例](../../../pages/component/slider.uvue)的「音量」拖到左右端点各 1 次，关闭组件的「轻震」后拖到端点为 0 次。记录只验证系统接收，实际手感需在手机上确认。
