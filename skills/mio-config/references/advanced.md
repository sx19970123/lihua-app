# 复杂场景

只读组件实际涉及的小节。以下例子说明四个试点的取舍，其他组件先核对自己的公开行为。

## 父子组件与插槽

先区分可覆盖的外观偏好和必须遵守的交互约束。例如子头像可以显式改形状，整组禁用的选择控件仍需拦住操作。不要把组解析后的所有默认值都展开成子项 Props，这会让更近的 Provider 失效。

- [AvatarGroup](../../../components/mio-avatar-group/core/config.ts) 沿用组上下文，组内共享实际直径和外观计算结果。[Avatar](../../../components/mio-avatar/core/avatar-config.ts) 在 setup 获取一次作用域。子项与组同作用域时复用计算结果，插槽另设 Provider 时才根据子项作用域计算。
- [组内外观](../../../shared/mio/avatar-appearance.ts)逐项比较来源。先看单头像显式值、组显式 `avatarProps`，再比较作用域距离。同层先取 `avatarGroup.avatarProps`，再取 `avatar`。高优先级形状会屏蔽低优先级半径，同一来源同时给出时半径优先。单项 `borderWidth: 0` 仍然有效。
- 普通字段用 `config.get`。只有跨字段优先级需要来源时，才用内部的 `useMioConfigScope`、`createMioConfigReader` 和 [resolveMioConfigField](../../../shared/mio/config/resolve.ts)。目前只有 `theme` 和 `avatarProps` 逐子项继承。新增对象字段时先明确是整体替换还是逐项继承，避免通用深合并。

回归时用两名同组成员和一个独立实例作对照，只给一名成员套 Provider。依次撤销成员、组和局部的设置，核对其他成员与独立实例。参考[头像用例](../../../scripts/mio-tests/config-avatar.mjs)。

## 扩展尺寸与自适应布局

公共 `size` 只接收 `small | medium | large`。纯像素尺寸可留在 Props。需要扩展档位时核对[尺寸归一化](../../../shared/mio/config/resolve.ts)，仅放宽组件类型会让扩展值在运行时被归一成中档。

Avatar 和 AvatarGroup 从各自 Props 选取 `size`，公共 `Pick` 只取 `motion`。两者的专属尺寸及平台覆盖支持 `xl` 和正有限像素值。独立 `avatar.size` 不决定组布局，`avatarGroup.avatarProps` 不接收尺寸。

组先保留请求值是否缺省，再用[尺寸表](../../../shared/mio/avatar-size.ts)换算。可展开组只有尺寸、间距均省略时才沿用自适应。显式 `gap: 0` 表示相接。布局、默认成员和命中区共用实际直径。核对插槽与数据两种模式，撤销专属尺寸时还要考虑上层公共尺寸。

## 动效、刷新率与轻震

`motion` 支持 `full` 和 `essential`。先列出必须保留的状态表达、跟手和操作反馈，再选可以省去的增强效果。`frameRate` 单独选 `system` 或 `maximum`。只监听需要处理副作用的字段，避免逐帧查找配置或重启播放。参考[动效分工](../../../docs/mio-component-motion.md#configprovider-如何接入)。

| 切换场景 | 应观察的行为 |
| --- | --- |
| [Switch](../../../components/mio-switch/core/switch-config.ts) 使用 `maxStretch: 0` 或 `elastic: false` | 前者仅关闭拉长，完整动效仍允许触壁压缩。后者关闭越界牵引 |
| 轻点或拖动中改为 `essential` | [滑钮运动](../../../components/mio-switch/core/switch-motion.ts)停止拉伸、牵引和碰撞，保留跟手、落位及加载提示。迅速切回 `full` 时旧形变不再出现 |
| 更改 `haptic` 或 `frameRate` | 轻震与动效强度独立，拖到端点再松手只反馈一次。沿播放计划确认执行层是否使用偏好。Switch 只有 App 原生跟手在触下时采用偏好，脚本数值轨道和 UIKit 沿用原调度。避免改写全局设置 |
| 头像切换内容或组内名片打开时改变动效 | Avatar 处理圆角和内容，AvatarGroup 处理聚焦、单行收展和增删补位。两者沿用系统减少动态效果判断。保留选中和展开状态，核对名片锚点与头像轮廓同步恢复 |

## 异步确认和原生分支

区分解析出的偏好和实例当前能否操作。Button 的 `disabled: false` 可以覆盖继承的禁用偏好，加载和冷却仍拦截点击。Switch 的禁用和只读独立继承，禁用优先决定外观。`modelValue`、`loading` 和 `beforeChange` 由实例管理。

仿照 [Switch 交互](../../../components/mio-switch/core/interaction.ts)和[确认用例](../../../scripts/mio-tests/config-switch.mjs)检查以下时间顺序。

1. 在松手前、同步确认回调内和等待异步结果时分别切换只读或禁用。覆盖响应式配置在同一轮内加锁又解锁的情况，检查按压形变恢复。旧请求即使晚到也不能提交或清掉新的等待状态。外部值接管、卸载后也检查过期回调。
2. 只改变外观或动效时，保留仍有效的确认。拒绝或抛错保持原值，成功只提交一次。受控模式核对父级接受、忽略和改写请求。
3. 共用一套解析结果检查自绘、系统控件和回退路径。UIKit 接管时不追加自绘轻震。区分接口调用、模拟器表现、真机触感和实际刷新率，分别说明覆盖范围。
