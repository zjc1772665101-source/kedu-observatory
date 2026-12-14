# R4 新任务接入与现场核证

**功能边界。** 这是一条从受信协调方到专属私有看板的最小上报通道，不是抓取聊天的扩展。浏览器从已有网关只读。未找到可依赖的 Activity 变更 webhook，前端不能自己发现所有任务。必须由协调方在派发、接单、关键进展、失败/恢复、验收时调用；再由已有、被授权的定期检查做兜底。不另建重复轮询。只有完成真实接线、独立唤醒再次成功后，才可以对相应来源宣称自动更新。

## 哪条数据能证明什么

| 来源 | 生产者和更新点 | 能证明 | 不能证明 |
| --- | --- | --- | --- |
| 协调方亲见的指派、执行者明确回执、复核者结果 | 已获授权的写入方使用单条 `pulse` | 对应时刻确有这条观测 | 未回报的内部动作、持续占用、真实模型和费用 |
| Activity 列表中的 topic | 同一方在现有检查点读取变化的 topic，按需取完整分页；只有通过范围与短名审查的主题可送 `batch` | 来源标为进行中、待关注、已完成 | 真实执行角色、完整历史、独立验收、进度百分比、资源 |
| 既有计数/资源采集 | 原独立 INGEST_KEY 上报器 | 经过原契约校验的计数、证明和资源记录 | 其他任务的存活，平台最终账单 |
| 浏览器 5 秒检查 / 手动刷新 | 当前登录所有者，只读 | 读取到了哪个已发布版本 | 5 秒内工作流必然有进展，自动触发执行或催办 |

每次采集只能读任务追踪所需信息，不随意接入历史、私人事项或无关监控。源 topic 不一定等于具体执行；不把一次 list 当作独立执行证明。**同一工作只确定一个稳定的生产方式和别名。** 及时上报和兜底都用该主题的 `fromTopic`，或从 Activity 兜底中明确排除已有手工命名的即时任务，不能让同一任务出现手动/自动两份。独立验收需要另有真实审查，不靠来源的 complete 自动填上。

## 私有边界与配置

1. 先从可信管理面读取当前确切站点；核对项目 ID、正式 HTTPS origin、`status=active`、`current_user_role=owner`。顶层与访问策略都必须是 `custom`，策略项目一致，唯一 allowed_users 记录是已接纳的非外部 owner，和唯一 allowed_account_user_ids 判等；编辑者、所有组与外部访问者均为空。不把原始 ID 打到日志。若缺字段或多用户则停，不用浏览器凭证补。应用依赖平台网关剥离伪造访客头；不要启用原始 Worker 公网直连。
2. 原 `SITE_HOST`、`OWNER_SHA256`、`INGEST_KEY`、D1 与迁移原样保留。登录前置不依赖 request.cf。新增原生 Worker secret 名称为 **CHECKPOINT_KEY**；其值由已授权管理者在内存调用 `deriveCheckpointKey(site.siwc_bypass_bearer_token,target.origin)` 得到，等于 HMAC-SHA-256（key = 原站点服务 token 文本；message = `kedu/checkpoint/v1` + 一个 LF + 完整 HTTPS origin，不含末尾斜杠）的 64 字符小写十六进制。服务端只存此值，不能用二进制解码后的 key 代替应用签名的十六进制文本。密钥不得写到源码、页面、自动化提示、argv、报告或共享目录。
3. 每次实际写入从原生管理面重新取服务通行凭证并检查边界；仅经 HTTPS 精确目标发送，禁止跳转、Cookie、个人账号、调试日志。派生 key 与平台 token **同源，不是独立第二因子**。作用是把消费者约束为短期、定路径、定正文的请求；未携带访客头也不等于服务身份。若管理面 token 轮换，旧派生值失配时必须拒绝。暂停本观测通道、核对正式站点和唯一所有者，受控重绑新派生 secret，复核新签名和旧签名拒绝后再开。绝不退化为匿名接口或自动重置。
4. 使用同一候选的 `dist/server/index.js`，保留原授权项目清单和 `drizzle/0000_snapshot.sql`。仅管理者可发布；本包不附站点清单和真实标识。服务不能读完整快照，浏览器不能写入。只有所有者能读 `GET /api/v1/snapshot`。

## 生产方入口

调用 `node adapter/relay.mjs`，不要附参数。进程通过可信父进程的受保护 stdin 接收 **一份** UTF-8 JSON 对象，使用 `/usr/bin/curl -q` 和标准输入配置；不使用 shell 命令拼接、不随重定向、不输出响应原文。支持 Node 24 内直接导入 `publishPulse`、`publishTopics`，或注入 `{fetcher:scopedCurl(target.origin)}`。在没有保护 stdin 的执行面，不把 token 拼进命令，改用有安全内存传递能力的协调进程，无法保障时停止。

- `site`：刚从 get_site 取到的**站点对象**（不是工具外层结果）。只保留 `id, status, current_live_url, current_user_role, access_mode, access_policy, siwc_bypass_bearer_token`；策略仅保留函数核验的字段。目标 `target` 从独立可信的已批准绑定构造，字段 `{projectId,origin}`，不能盲目信任任意源数据自报目标。
- 单条：`{site,target,pulse}`。以下是纯合成形状，不可以照抄时间、假冒现场。严格白名单，可选字段只有 `attempt` 和 `reason`。

```json
{"task":"sample-watch","title":"示例 · 版面核对","id":"baseline","phase":"running","role":"implementer","stage":"baseline","at":"2026-05-01T13:30:00.000Z"}
```

- `task` 最长 27，`id` 最长 15；首字符小写字母，其余小写字母、数字、连字符，避免长数字。标题 2–36 字，同任务不可变，必须人工或按预审清单审查；结构过滤不能代替内容授权。只写安全概括，不向页面转发完整标题、原话、源码、录音、路径、账号、凭据、附件、内部 URL、错误日志或原始标识。
- `phase`：requested / starting / running / blocked / failed / review / accepted / cancelled / unknown。角色：coordinator / implementer / reviewer / owner / service / collector。阶段：activity / received / dispatch / started / baseline / research / design / build / integration / testing / check / review / fix / retry / release / readback / delivery / cleanup / paused / cancelled。
- `failed` 或 `blocked` **必须**有 `reason`，其他情况不带。可选 access / login / input / timeout / network / startup / quota / test / platform / upstream / other。首次 attempt=1；启动失败后重试须明确 `stage:retry`、`attempt:2`，记录真实新时刻；不能只把失败改成运行。取消需阶段与状态都为 cancelled；accepted 需前态 review，由与上次不同的 reviewer/owner 在 review 阶段确认。证据字段表达来源所作声明，签名不等于独立第三方证明。
- 时间为来源实际发生/确认的 UTC RFC3339 秒或毫秒；若只知道核对时间，应明确选 `stage:check`，不能倒填实际启动。新事件不得早于 7 日或晚于当前 60 秒。一个任务必须严格晚于其上次记录，跨任务独立。终态不可重新开启。
- 批量：`{site,target,batch}`。每项严格为 `{fields:{activity_id,status,last_meaningful_update_time},approvedTitle}`。这个对象只在协调方内存中处理，原始 ID **不发往站点**。不传 `description`、附件、消息 ID、模型名或完整响应。stable alias 按域隔离 SHA 生成。in_progress→running 来源标记；needs_attention→unknown；complete→review 待验，均为 collector。没有可靠时间的条目返回 NO_EVIDENCE，不替换成当前时间。最后有意义的变更为主；last_activity_at 仅用于发现候选，不用于刷新证据。
- 时间小数保留至 9 位用于确定性事件别名（补零等价）；公开快照仍为毫秒。不同事件落在同一毫秒或顺序倒置时明确冲突，不能自增时间“修复”。同一批重复相同主题合并，冲突主题和多余字段在任何写入前拒绝。每批≤30 个主题，超过要分批；只送新变化。未知首批应从批准的接入时刻建立水位而非倾倒历史。每个已核对短名需长期稳定。
- 协调方在**离开浏览器**的可信进程中保存最少的非明文游标（主题别名、事件别名与已核证 revision）；不要把本包误作已接通的调度器。分页未完、授权失效、未获新版本或报告失败不能推进该主题水位。未改动无需重复发送；丢失游标可以原样重试，重复不会更新来源或观察时钟。未观察到的中间状态无法从当前快照反推。

## 协议、丢回执与故障

- 对 `POST /api/v1/checkpoint` 和 `POST /api/v1/receipt` **分别**签名，正文为相同的、紧凑且不超 1,024 B 的 `JSON.stringify(pulse)`。有效期 ±90 秒。四行签名串 `POST`、精确路径、Unix 秒、正文 SHA-256 小写十六进制，以 LF 分隔，无末尾换行；使用 CHECKPOINT_KEY 这串文本做 HMAC-SHA-256。请求头 `content-type: application/json`、`x-observed-seconds`、`x-note-signature`、`oai-sites-authorization: Bearer …`。拒绝来源头、浏览器 fetch 标记及访客头。
- 写后必须独立回读同一事件。成功只返回 `revision, observedAt, taskId, eventId, digest` 和写入侧的 `duplicate`；回读不返回内容，也不接受枚举快照。delivery side 的 digest 是发来正文的完整 SHA-256；存储事件标识带 88 位指纹，按该指纹和任务/事件别名验证幂等。相同正文重新签发可重试，换字段或字段顺序算不同请求。同一别名的不同正文不能覆盖。revision/observedAt 是**当前确认窗口**，后续其他任务也可能前进，不可当作原始事件时钟。
- 单槽 CAS 更新冲突至多重读重试三次。客户端网络未知、408/429/500/502/503/504 最多三次，重新签名但原文不变；已写未收到响应也不得换 ID 或时间。400 不合规，403 身份/密钥/时间，404 没找到精确回执或路径不符，409 冲突/顺序/容量，413 字节超限，503 未就绪。必须停下来查明问题，不能用无签名回退。CLI 返回 0 表示全部获 ACK（检查 skips）；1 是入口或单条失败；2 是批次部分失败，`verified` 是已核证前缀，`failure.index` 是首个未核证，`remaining` 包含它和所有未尝试项。不能把 remaining 说成运行。
- 应用窗口：100 个任务、2,500 条事件、1,200,000 规范化字节；任一≥80% 有界面提醒。按 [归档步骤](CONTRACT.md) 先导出、回导比对、停止观察侧写入、保留旧库和当前执行状态，再授权独立目标切窗。单事件接口只认 counter-feed。**前缀含 dot- 的任务不能用整流导回新库**；有活跃的协作任务时应保持旧库、先完成独立且经授权的校验迁移，不要直接清库或靠完整 ingest 重建。这一版没有自动归档程序。已满时写入拒绝，旧任务可读，读到旧状态不代表新进展。

## 真实验收次序

1. 用已有终态和实际事件数建立基线；保留所有者可核查的版本与摘要。在隔离数据上先运行 `node --test tests/pulse.test.mjs` 和受管浏览器矩阵。
2. 选一项确有证据的新工作。由合法协调方提交已观察的状态，核对 write/read、摘要、时间与匿名 ID。顶层所有者页面自动出现新任务，不得手动导入、重置流、改公开权限或用演示内容冒充。
3. 采集至少两次真实状态变化并逐次回读，检查历史、新旧任务、旧终态与已保留的当前选择；再原样重试一次，检查无新增版本。启动失败、过期与重试的负例在隔离环境完成，不在生产编造假故障。
4. 独立后续协调会话按原授权取得目标配置、项目访问与变更水位，真实读取下一次事件；确认未变化项不变，和采集时钟、展示时钟相互独立。失败时由协调方记录未核证和卡点，不影响原任务执行。只完成步骤 1 不能代表 2–4 已完成。
