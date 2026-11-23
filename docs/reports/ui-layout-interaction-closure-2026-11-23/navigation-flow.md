# 导航流（Navigation Flow）

## 左侧导航结构（仅 6 项）

```
品牌「Morrow」 ──点击──> chat
[1] 对话        ──> chat
[2] 目标 (Work) ──> work      （goals 全局改名，无残留引用）
[3] 记忆海洋    ──> memory
[4] 对话历史    ──> history   （新增视图）
[5] 人格        ──> personality（新增视图）
[6] 设置        ──> settings
工具区: 搜索(Ctrl+K) / 通知(Ctrl+N) / 账户  —— popover，不切视图
折叠钮: 侧栏收起/展开（布局类操作，不改激活视图）
```

## 视图切换规则（applyView / shell-ui.ts）

1. 单激活约束：同一时刻恰好一个 `.view.active` 与一个 `.nav-item.active`（models/providers 无导航按钮，仅可从 Settings 跳转进入，测试覆盖）。
2. 其余视图以 `hidden` 属性隐藏（不是 display 类，保证可访问性语义）。
3. **滚动位置记忆**：离开视图时记录 `.main-panel.scrollTop`；返回该视图时恢复。场景 1 断言 300px 滚动往返保持 ≥280。
4. 品牌点击固定回 chat（无论当前视图）。
5. 导航按钮缺失 = 初始化失败（throw），不允许静默降级（renderer-shell 测试覆盖）。

## 跳转流（非导航按钮入口）

| 入口 | 目标 | 行为 |
| --- | --- | --- |
| Settings→Models 按钮 | models 视图 | `data-open-view` 属性统一绑定 |
| Settings→Providers 按钮 | providers 视图 | 同上 |
| 全局搜索选中会话 | chat | conversations.read → 写入/选中 `#conversation-select` → 触发 change |
| 全局搜索选中记忆 | memory | applyView('memory') + 列表 scrollIntoView（存在才调用） |
| 全局搜索选中反思 | personality | applyView('personality') + 页面数据刷新 |
| History 行「打开」 | chat | 同会话选中流 |
| History 删除确认后 | 停留 history | 列表即时重渲染 + toast |
| 账户 popover「打开设置」 | settings | 先 closeTopOverlay 再跳转 |
| New Discourse | chat | conversations.create → 选中新会话 → toast |

## 弹层进出规则（overlays.ts）

- **栈式管理**：dialog/popover 可叠加，`closeTopOverlay` 只关最顶。
- **Esc**：优先关最顶层弹层；无弹层且 rail 详情开着时关 rail 详情（两层不竞争，keydown 顺序保证）。
- **焦点圈禁**：dialog 打开时 Tab 循环限制在面板内，关闭后焦点归还触发元素。
- **Ctrl+K / Ctrl+N**：全局快捷键，输入框聚焦时仍可用（不依赖焦点位置）。
- **Toast**：单向通知，无焦点管理，自动消退。
