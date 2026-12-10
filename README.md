# dsh-todo-keepalive

让 DSH 的 todo 清单跨轮次活着，并默认展开。

## 它修的两个问题

1. **投影每轮清零。** `dsh-tool-todo` 的投影规则里有一行 `turn/start → null`，所以输入框上方那条进度只活到「模型写完 → 你按下发送」。你看的时候它已经没了。
2. **默认折叠。** 自带 dock 是 `useState(true)`，永远以折叠态出现。那是打包产物里的硬编码，配置改不到，只能由客户端插件遮蔽替换。

## 它做什么

**Host 半（index.js）**

- 监听 `session/event`，记住每个会话最后一次 `todo/write` 的整份清单；
- 每轮第一次 `agent/pre-step` 时把清单原样补写回会话（`todo/write` 会话事件，不是工具调用：对话流里不多一行，模型看不到，不耗 token）；
- 记忆落盘在 `~/.dsh/todo-keepalive/state.json`，所以插件重载、profile 重组、应用重启都不失忆；
- 全项已完成的清单**不再续挂**（干完就退场，不会留一张 100% 的卡挂在后面每一轮）；
- 记忆按会话 id 存，最多保留 50 个会话，超出淘汰最久未写的。

**Client 半（client.js）**

- 注册 `conversation.input.dock` 的同名同 id 条目、`priority: -1`，遮蔽自带的折叠版（不会出现两条清单）；
- 卡片默认展开：头部「任务 N/M」「已完成 a · 进行中 b · 待处理 c」，逐项 ✓ / ●（脉冲）/ ○；
- 尺寸全部用 `em`，跟随宿主的 ui-theme 字号；卡片最宽 44em，列表超长时在卡内滚动（38vh 封顶）；
- 无障碍：`aria-expanded`、每行一个对屏幕阅读器可见的状态词；`prefers-reduced-motion` 下关闭脉冲。

## enforce：动手不动清单就提醒一次

默认开启。判据（全满足才提醒）：

- 本会话已产生 **≥6 次**成功的顶层工具调用（`TODO_KEEPALIVE_MIN_CALLS` 可调）；
- 其中至少一次**不是只读工具**（read/glob/grep/web_*/list_*/ask_user_question 之外的都算，`TODO_KEEPALIVE_REQUIRE_WRITE=0` 可关掉这条）；
- 本会话**从未**写过 `todo_write`；
- 每个会话只提醒**一次**。

提醒是一条 `user` 角色、来源 `plugin:dsh-todo-keepalive` 的 notice 消息，内容包含「如果这件事确实只有一两步，忽略本条，不必为了响应提醒而造清单」——避免把纪律变成刷单。

它**绝不自动写清单**：清单必须模型自己写，否则就是假进度。

| 环境变量 | 默认 | 含义 |
|---|---|---|
| `TODO_KEEPALIVE_ENFORCE` | `on` | `0` 关闭提醒 |
| `TODO_KEEPALIVE_MIN_CALLS` | `6` | 触发阈值 |
| `TODO_KEEPALIVE_REQUIRE_WRITE` | `on` | `0` 时纯只读会话也会被提醒 |

## 已知边界

- 只能表达三态：`pending / in_progress / completed`，没有 skipped / failed——那是宿主 schema，插件不碰。
- 位置在**输入框上方**（composer dock），不在对话流里；后者要改 `ui-conversation` 的客户端源码。
- 文案硬编码中文，不跟随界面语言。
- 清单正文会写进 `state.json`（本地 home 目录），介意的话每次用完删掉该文件即可。

## 安装

```powershell
New-Item -ItemType Junction -Path "$env:USERPROFILE\.dsh\profiles\desktop\node_modules\dsh-todo-keepalive" -Target "<本目录>"
# 在 profile 的 cordis.patch.yml 追加：
#   - insert:
#       - id: todo-keepalive
#         name: dsh-todo-keepalive
```

启用了 HMR 的桌面/Web 组合会热重载 patch；客户端半需要浏览器刷新一次。

## 卸载

删掉 patch 里那段与 node_modules 里的链接，并删除 `~/.dsh/todo-keepalive`。
