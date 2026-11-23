# Morrow 全局页面空间布局与导航交互规范 — 交付报告

- 分支：`feature/ui-layout-interaction-closure`（基线 `research/glm-morrow-rd-preparation-20261103`）
- 日期：2026-11-23
- 范围：三栏布局（左导航 / 中央主页面 / 右侧上下文辅助区）、8 个中央页面、弹层体系（居中 dialog / popover / toast）、真实 IPC 数据接入、8 场景验收

## 交付内容

| 模块 | 文件 | 说明 |
| --- | --- | --- |
| 布局骨架 | `src/renderer/index.html` | 三栏 grid；左侧导航 6 项 + 搜索/通知/账户工具区；中央 8 视图（chat/work/memory/history/personality/settings/models/providers）；右侧 context-rail；overlay/popover/toast root |
| 视图切换 | `src/renderer/src/shell-ui.ts` | ViewName 8 视图、导航仅 6 项（models/providers 从 Settings 跳转）、滚动位置记录/恢复、品牌点击回 chat、侧栏折叠 |
| 弹层体系 | `src/renderer/src/overlays.ts` | openDialog/confirmDialog（居中+焦点圈禁+Esc）/openPopover/showToast/Ctrl+K/Ctrl+N |
| 右侧辅助区 | `src/renderer/src/context-rail.ts` | 默认六节（工作记忆/情绪状态/人格摘要/活跃兴趣/反思/认知活动）；单项详情抽屉（记忆/情绪/人格维度/消息）在 rail 内开合，显式关闭按钮 + Esc，关闭后恢复默认节，不触碰中央页 |
| 详情正文 | `src/renderer/src/context-detail-bodies.ts` | 记忆/情绪/人格维度详情的结构化正文（禁用态如实显示真实状态文案，不造假数据） |
| 中央页面 | `src/renderer/src/pages-ui.ts` | History 页（搜索/收藏/重命名/居中删除确认/点击载入）、Personality 页（保存/维度详情入右栏/成长回退）、Settings 分类内部导航（主题真实切换/通知快捷操作/About 真实版本）、全局搜索（Ctrl+K，会话/记忆/反思三源）、通知与账户 popover、New Discourse |
| 数据接入 | `src/shared/contracts.ts` 现有 IPC | cognition.getFeelingState、selfModel.listInterests/listReflectionRuns/listReflectionFindings、memories.list/search、conversations.*、personality.get/save/history/growthRollback、reminders.getSnapshot/muteForOneHour/unmute、continuity.listPendingItems、getAppInfo |
| 样式 | `src/renderer/src/style.css` | 三栏 grid、rail/settings/history/personality/overlay/popover/toast 样式、1280/900/640 三档响应式 |
| 测试 | `tests/renderer-shell.test.ts`（6）、`tests/ui-layout-scenarios.test.ts`（8）、`tests/acceptance/scenarios.test.ts`（7，原有） | shell 状态机 + 8 场景验收（jsdom 驱动真实 renderer 模块） |
| CDP 验收脚本 | `scripts/ui-layout-smoke.mjs` | 驱动构建产物的 8 场景 CDP 脚本（见下方"环境限制"） |

## 验证结果

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 类型检查 | `tsc --noEmit` | 通过（0 错误） |
| Shell 单测 | vitest `tests/renderer-shell.test.ts` | 6/6 通过 |
| 8 场景验收 | vitest `tests/ui-layout-scenarios.test.ts` | 8/8 通过 |
| 原验收回归 | vitest `tests/acceptance/scenarios.test.ts` | 7/7 通过 |
| 全量回归 | vitest 全套件 | 1014 测试：1009 通过 + 5 跳过；2 个套件级失败为环境性问题（esbuild 临时目录写权限，见 regression 说明），将 TMP 重定向到 E 盘后单独复跑 11/11 通过 |
| 构建 | `electron-vite build` | 通过（main/preload/renderer 全部产出） |

## 环境限制（如实记录）

本机（Windows，Chromium renderer 沙箱无法初始化，`app.enableSandbox` 生效）下 Electron 渲染进程启动即崩溃（0xC0000005），`scripts/smoke.mjs` 官方冒烟同样退出（其在注释中已记录该主机限制）。因此：

- **8 场景验收以 jsdom 驱动真实 renderer 模块完成**（`tests/ui-layout-scenarios.test.ts`）：真实 click/keydown 事件流、真实 DOM 状态断言、`window.morrow` 桥以同契约内存 stub 接入（含真实错误路径：`IpcResult.ok=false` 传播）。
- `scripts/ui-layout-smoke.mjs`（CDP + Page.captureScreenshot）已交付，在沙箱可用的环境可直接运行并产出截图证据；本机无法产出截图 evidence，故 evidence/ 目录附 DOM 断言说明而非空截图。

## 详细文档

- [page-placement-matrix.md](./page-placement-matrix.md) — 页面放置矩阵（什么进中央、什么进辅助区、什么弹层）
- [navigation-flow.md](./navigation-flow.md) — 导航流（含视图切换/滚动恢复/品牌返回/侧栏折叠）
- [layout-state-behavior.md](./layout-state-behavior.md) — 布局与状态行为（rail 抽屉状态机/弹层栈/响应式）
- [acceptance-matrix.md](./acceptance-matrix.md) — 8 场景验收矩阵
- [test-results.json](./test-results.json) — 机器可读测试结果
- [evidence/](./evidence/) — 证据说明
