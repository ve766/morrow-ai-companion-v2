# 页面放置矩阵（Page Placement Matrix）

规范原则：**中央 = 主页面（一次一个）；右侧辅助区 = 持续上下文 + 单项详情抽屉（永不承载整页）；弹层 = 原子操作确认/快查（居中 dialog / 就近 popover / toast）**。

## 中央主页面（8 个视图，一次只激活一个）

| 视图 | data-view | 导航入口 | 内容 |
| --- | --- | --- | --- |
| Chat | `chat` | 左导航第 1 项 + 品牌点击 | 对话主界面（会话选择/消息流/输入） |
| Work（目标，原 goals 改名） | `work` | 左导航第 2 项 | 目标/提醒管理（reminders.getSnapshot、mute/unmute） |
| 记忆海洋 | `memory` | 左导航第 3 项 | 记忆列表/搜索/状态（memories.list/search） |
| 对话历史 | `history` | 左导航第 4 项 | 会话历史列表/搜索/收藏/重命名/删除（conversations.list/read/delete） |
| 人格 | `personality` | 左导航第 5 项 | 人格四维度编辑 + 版本历史 + 成长回退（personality.get/save/history/growthRollback） |
| Settings | `settings` | 左导航第 6 项 | 10 分类内部导航（General/Appearance/Models/Providers/Data/Shortcuts/Notifications/About 等），分类切换只换中央内容不换视图 |
| Models | `models` | Settings→Models 跳转按钮 | Provider 卡（自 Settings 迁入，ID 全保留：#provider-status/#provider-api-key/#provider-feedback 等） |
| Providers | `providers` | Settings→Providers 跳转按钮 | local-provider 卡（自 Settings 迁入，ID 全保留） |

## 右侧上下文辅助区（context-rail，始终存在）

| 节 | ID | 数据源 | 禁用/不可用态 |
| --- | --- | --- | --- |
| 工作记忆 | `#cr-working-memory-list` | memories.list → status=active 前 5 条，点击开记忆详情抽屉 | 「记忆状态不可用。」 |
| 情绪状态 | `#cr-emotional-state-body` + `#cr-emotion-detail-open` | cognition.getFeelingState（效价/激活/张力 + 最近 2 事件） | 「本地认知未启用：不运行感受计算，不保存结构化状态。」 |
| 人格摘要 | `#cr-personality-summary-body` | personality.get（三数值 + systemRules） | 「人格状态不可用。」 |
| 活跃兴趣 | `#cr-interests-list` | selfModel.listInterests → status=active 前 4 条 | 「兴趣状态不可用。」 |
| 反思 | `#cr-reflection-list` | selfModel.listReflectionRuns → latest.id → listReflectionFindings 前 3 条 | 「反思状态不可用。」 |
| 认知活动 | `#cr-cognitive-activity-body` | feeling.eventCount | 「认知活动不可用。」 |

## 详情抽屉（rail 内开合，非弹层、非中央页）

| 抽屉 | 打开方式 | 正文 |
| --- | --- | --- |
| 记忆详情 | 点击工作记忆条目 | memoryDetailBody（currentText/敏感度/来源/状态/时间） |
| 情绪详情 | 点击情绪卡「详情」按钮 | emotionDetailBody（数值 + recentEvents；不可用时如实显示） |
| 人格维度详情 | 点击中央人格页维度卡 | dimensionDetailBody（维度名/当前值/说明/最近版本历史） |

## 弹层

| 弹层 | 类型 | 触发 | 内容 |
| --- | --- | --- | --- |
| 全局搜索 | 居中 dialog | `#global-search-trigger` 或 Ctrl+K | 会话/记忆/反思三源实时搜索；选中跳转中央页 |
| 删除会话确认 | 居中 confirmDialog（danger） | History 页删除按钮 | 明确告知进入删除记录、不出现在普通备份 |
| 重命名会话 | 居中 dialog | History 页重命名按钮 | 输入框 + 保存 |
| 通知 | popover（顶栏锚点） | `#notifications-trigger` 或 Ctrl+N | continuity.listPendingItems + reminders 快照；全部标记已读（本会话级） |
| 账户 | popover（顶栏锚点） | `#account-trigger` | 本机模式声明 + 真实 appInfo + 打开设置跳转 |
| Toast | toast root | 操作结果 | 成功/错误/信息三类，自动消退 |
| Provider 发送确认 | 原生 dialog（产品既有） | 发送/测试连接/生成记忆候选 | 保持原有合规确认流 |
