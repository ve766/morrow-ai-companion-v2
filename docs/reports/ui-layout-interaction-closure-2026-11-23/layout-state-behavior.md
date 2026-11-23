# 布局与状态行为（Layout & State Behavior）

## 三栏 Grid 布局

```
┌──────────┬──────────────────────────────┬───────────────┐
│ #app-    │ .main-panel（唯一滚动容器）   │ #context-rail │
│ sidebar  │   .view.active（8 选 1）      │   默认六节 /  │
│ （导航） │                              │   详情抽屉    │
└──────────┴──────────────────────────────┴───────────────┘
   固定宽            弹性宽                      固定宽
```

- 三栏同时存在；侧栏可折叠（布局操作），rail 可折叠（布局操作），**中央页面永不因两栏操作而重置**。
- rail 详情抽屉是 rail 内部的第二面板（`#context-rail-default` ↔ `#context-rail-detail` 互斥显示），不是覆盖层——不遮挡中央任何可交互元素。

## rail 详情抽屉状态机

```
(default) --openDetail(payload)--> (detail)  defaultPane.hidden=true
                                          detailPane.hidden=false
                                          lastFocus 保存，close 按钮聚焦
(detail)  --closeDetail()------> (default) detailPane.hidden=true
                                          defaultPane.hidden=false
                                          lastFocus 归还焦点
(detail)  --Esc(无弹层时)------> (default) 同上（keydown 委托在 document）
```

- `isDetailOpen()` 暴露给测试/兄弟模块。
- 打开新详情时直接替换标题与正文（detail → detail），不闪回默认节。
- 侧栏折叠按钮在 ≤1280px 时切换 rail 抽屉式显隐（`context-rail-open`），>1280px 切换列折叠（`context-rail-collapsed`）；aria-expanded 同步。

## 弹层栈与焦点纪律

- `#overlay-root`：backdrop + `.overlay-dialog[role=dialog]` 居中；栈式（可多层），Esc 关最顶。
- `#popover-root`：面板锚定触发按钮附近，关闭按钮 + Esc + 点击外部；**永不替换中央页**。
- `#toast-root`：toast 单向通知。
- dialog 打开：焦点进面板（首个 autofocus 或面板本身），Tab 圈禁；关闭：焦点归还。

## 数据状态约定（真实 IPC，不造假）

- 每个数据节独立 try/catch：**一个源失败不影响其他节**，失败显示真实错误/「不可用」文案，绝不显示编造数据。
- 认知禁用时情绪节如实显示「本地认知未启用……」，详情抽屉同样（emotionDetailBody 渲染 available=false 分支）。
- reflection 依赖链：listReflectionRuns → latest.id → listReflectionFindings({runId})；无 run 时显示「最近没有反思结论」。
- growthRollback 契约需要 dimension：对三个数值维度逐一尝试真实回退，成功即停并刷新页面；全部失败时 toast 真实错误（不伪造成功）。
- Settings/Appearance 主题切换写入 localStorage（`morrow-appearance-theme`）并立即应用 `data-theme`。

## 响应式三档

| 断点 | 行为 |
| --- | --- |
| >1280px | 三栏完整；rail 折叠 = 收列 |
| 900–1280px | rail 变固定抽屉（transform），按钮切换 `context-rail-open`；中央保持全宽可用 |
| ≤900px | 侧栏可折叠、rail 抽屉化加强；640px 以下行内布局压缩 |

所有断点下：导航可点、中央页面不重置、rail 详情关闭后回到默认节。
