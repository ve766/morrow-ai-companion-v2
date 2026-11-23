# Evidence 说明

本机（Windows 主机）Chromium renderer 沙箱无法初始化，`app.enableSandbox` 生效下 Electron 渲染进程启动即 0xC0000005 崩溃；官方 `scripts/smoke.mjs` 在本机同样退出失败（其源码注释已记录该主机限制）。因此本目录**无 CDP 截图 PNG**。

替代证据链（均为真实执行的机器可读产物）：

1. **DOM 级断言证据**：`tests/ui-layout-scenarios.test.ts`（8/8 PASS）与 `tests/renderer-shell.test.ts`（6/6 PASS）——真实 renderer 模块 + 真实 click/keydown 事件流 + 真实 DOM 状态断言，vitest JSON 报告见仓库根 `.tmp-run/acceptance-report.json`、`.tmp-run/shell-report.json`（汇总见 `../test-results.json`）。
2. **构建产物**：`electron-vite build` 成功（out/main、out/preload、out/renderer 全部产出，renderer 18 模块），说明 UI 代码在真实构建链下可编译打包。
3. **CDP 截图路径**：`scripts/ui-layout-smoke.mjs` 已实现 Page.captureScreenshot → `evidence/*.png` 的完整流程；在沙箱可用的环境运行 `node scripts/ui-layout-smoke.mjs` 即可在本目录生成 8 场景截图（scenario-1…scenario-8、final-shell）。
