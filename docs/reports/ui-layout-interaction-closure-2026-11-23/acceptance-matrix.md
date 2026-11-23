# 8 场景验收矩阵（Acceptance Matrix）

执行文件：`tests/ui-layout-scenarios.test.ts`（jsdom 驱动真实 renderer 模块 + 同契约 window.morrow stub）。
结果：**8/8 PASS**（详见 test-results.json）。

| # | 场景（规范第 7 节） | 关键断言 | 结果 | 证据 |
| --- | --- | --- | --- | --- |
| 1 | Chat → Settings → Chat：会话与滚动位置恢复 | 返回后 `#conversation-select` 值不变；`.main-panel.scrollTop ≥ 280`；Settings 仅出现在中央（rail 无「通用」文案）；单激活约束保持 | PASS | 断言 1 |
| 2 | 记忆海洋 → rail 详情 → 关闭 | 详情在 `#context-rail` 内部；开时默认节 hidden、关时恢复；中央视图保持 memory | PASS | 断言 2 |
| 3 | 人格维度卡 → rail 详情 → 关闭 | `#pd-warmth-value` 关闭前后一致（55）；标题含「温和程度」；中央页保持 | PASS | 断言 3 |
| 4 | 对话历史加载 + 点击载入 | 列表按 updatedAt 倒序（Beta talk 最新在前）；点击后切到 chat 且 `#conversation-select` 选中对应会话 | PASS | 断言 4 |
| 5 | 全局搜索 → 选中跳转 | 居中 dialog 打开、输入框聚焦；输入 MORROW 出现记忆结果；选中后 dialog 关闭且跳到 memory 视图 | PASS | 断言 5 |
| 6 | 通知 popover 不触碰中央页 | popover 在 `#popover-root`（非 `.main-panel` 后代）；内容含真实待确认项；关闭后激活视图不变 | PASS | 断言 6 |
| 7 | 详情抽屉永不覆盖中央主操作 | 抽屉 DOM 位于 rail 列内（非 main-panel 后代）；Esc 关闭且默认节恢复 | PASS | 断言 7 |
| 8 | 折叠切换 + 导航全通 + Esc 关 dialog | rail 折叠类可逆；6 个导航视图逐一激活成功；Esc 关闭居中 dialog 后仍停留在当前中央页 | PASS | 断言 8 |

## 附：shell 状态机单测（tests/renderer-shell.test.ts，6/6 PASS）

| 用例 | 覆盖 |
| --- | --- |
| 恰好一个视图 + 一个导航按钮激活 | 单激活约束 |
| 其余视图以 hidden 隐藏 | 可访问性语义 |
| chat → settings → chat 恢复滚动 | 场景 1 的状态机级验证 |
| 多次切换保持滚动记忆 | 记忆表完整性 |
| rail 视图导航按钮缺失时初始化失败 | 无静默降级 |
| 初始为 chat 激活 | 默认态 |

## 环境限制说明

本机 Chromium renderer 沙箱无法初始化（`app.enableSandbox` + 主机限制），Electron 完整链路（含 CDP 截图）不可用；官方 `scripts/smoke.mjs` 在本机同样以 0xC0000005 退出（其注释已记录该主机问题）。故：

- 8 场景以 jsdom 执行**真实模块代码**（非 mock 模块）：真实事件派发、真实 DOM 状态、真实 `IpcResult` 错误路径。
- `scripts/ui-layout-smoke.mjs`（CDP + 截图）已交付，可在沙箱正常的主机直接运行产出 evidence PNG。
