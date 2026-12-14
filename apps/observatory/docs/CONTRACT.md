# 刻度 v1：接入定义

契约以 `src/contract.mjs` 中的 `snapshot`、`advance` 和 `stateOf` 为准。读取时只输出白名单字段，显式检查枚举类型；任务状态由快照决定，不能用迟到的一条日志改掉任务结论。

## 接任意类型的任务

以下是**结构示例**，不是实测任务。用实际授权的数据替换示意项，使用新的、稳定的数据流别名，不要把示例或测试数据伪装为实时状态。

```json
{
  "schema": 1,
  "stream": "my-work",
  "revision": 1,
  "observedAt": "2026-05-01T05:01:00Z",
  "tasks": [{
    "id": "typeset",
    "title": "排版检查",
    "group": "文档",
    "phase": "requested",
    "actor": {"name": "排版组", "role": "制作者", "requested": "指定配置"},
    "updatedAt": "2026-05-01T05:00:00Z",
    "source": "coordinator",
    "next": "先确认执行者已接单，再开始第一轮检查。"
  }],
  "events": [{
    "taskId": "typeset",
    "id": "handoff",
    "seq": 1,
    "at": "2026-05-01T05:00:00Z",
    "source": "coordinator",
    "kind": "request",
    "actor": "派发者",
    "text": "提交排版检查任务。"
  }]
}
```

不计数任务可以省略 progress。单个实体标识限定 1–40 个拉丁字母、数字、点、短横线和下划线，以字母或数字开头。生产者应提供项目内不透露真实身份的别名。stream 的 `sample`、`qa-feed` 为保留值。revision 为正安全整数，必须单调上升。整个记录必须是完整窗口，不能只发变化部分。

**同一数据源的完整窗口：**

- 时间字段必须是 UTC ISO 字符串，以 Z 结尾，秒或 3 位毫秒。时间顺序：事件 / 证据 ≤ 所属任务 updatedAt ≤ 快照 observedAt。confirmedAt 是有限期的真实心跳；progressAt 是最近一次新增产出。它们都不能靠采集成功刷新。页面按北京时间显示，浏览器读取时间单列。
- phase：`requested / starting / running / blocked / review / accepted / failed / cancelled / unknown`。同一次失败后重新执行，必须增加 attempt；新尝试不能删除旧事件。已验收、已取消是任务终态；重开使用新任务 ID。
- source：`coordinator / agent / service / monitor / storage / reviewer / owner`。actor.confirmed 若存在，必须配 actor.proof（source 只能是 service、monitor、owner，并有 at）。requested 不是实际配置。这里验证结构与出处类型，不验证上游是否说真话；签名生产者必须先核实原始证据。
- progress：`{made, saved, total, needsSave, unit}`。made、saved、total 均允许 null；null 不是零。需要保存时，必须把 needsSave 设为 true，不能凭“没接入”假定无要求。若保存回执暂时领先，made 改为 null，previousMade 记录最后有依据的产出下界。单次尝试不允许已知总数或计数缩减、已要求保存后来降级为无需保存。
- steps：每个子步骤有 id、name、phase、actor、updatedAt，可带 attempt、note 和前置 ID 列表 depends。前置步骤必须存在且无环。同一步失败后重试须递增步骤的 attempt。
- milestones：`{id,name,count,total,unit,source,at,indices?}`。可附已验明的编号集合；编号限 0 到 total−1，不重复，不可跨版本悄悄删除。审核时每一项都要满额。
- evidence：`{id,label,detail,source,at}`。acceptance 为 `{by,proofId}`，by 不得是该任务当前执行者，proofId 必须指到 reviewer 或 owner 回执。accepted 还要求全部步骤已验收、已知总量达到、所需保存计数与产出一致。验收和资源回收分开。
- resources：`{id,name,state,mustRelease,source,at,rate?,used?,unit?}`，state 为 pending、active、releasing、released 或 unknown。rate 是每小时费率；used 是累计用量。记录费率不直接换算余额。释放需要 service、monitor 或 owner 依据；已释放的 ID 不得复用。
- events：同一条事件使用 (taskId, source, id) 去重，重复且同内容才接受；seq 在任务内唯一，旧事件不能补写改词或删除。kind 为 request、start、progress、persist、warn、error、retry、recover、verify、release、cancel 或 note。可以指定 stepId 与 attempt。故障和恢复应各保留事件，actor 记录当时执行者，不用今天的负责人倒填旧历史。

## 多个独立来源合并

采集端可以用 `adapter/assemble.mjs`，不用为了两个系统中都有 task ID=1 而改动它们。首次把每个已授权、已脱敏的 v1 上游快照分配给一个稳定别名：

```js
import { assemble } from './adapter/assemble.mjs'
const first = assemble(null, {build: buildRecord, voice: audioRecord}, {
  stream: 'workbench', revision: 1, observedAt: firstReadUtc
})
const second = assemble(first, {build: newerBuildRecord}, {
  stream: 'workbench', revision: 2, observedAt: secondReadUtc
})
```

只将 `second.record` 交给页面或签名器。完整的 `second` 是采集端的**私有断点**，含各源的历史与当前结果，仅在成功写入并核对后保留到可信私有存储中。别名使用 1–12 位小写拉丁字母、数字或短横线，以字母开头。外部任务 ID 用别名分域；太长则以短摘要代替，碰撞时整批拒绝。某个源本次没有响应，请省略该别名。它的上次快照和原时间保留，过期仍会变黄；不能把它替换成空列表或把采集时间冒充进展。上游同一版本出现不同内容、把旧版伪装成新进度、隐去旧回执或来源混用，合并失败且不修改之前的输入对象。

## 分段计数适配器

`adapter/import.mjs` 只读取标准输入，四个参数依次为起始 UTC 日期、目标段数、实际采集 UTC 时间、版本。示意输入，不要转发原始日志：

```text
16:00:03Z progress 2 5 3
16:00:05Z persisted 4
16:00:05Z persisted 5
```

progress 是“原生成数、新生成数、增量”，persisted 是已收到保存回执的累计数。可在每行时间前给出完整日期，如 `2026-05-01T16:00:03Z`。仅时分秒时只自动识别 23 点跨到 00 点，跨长时间或多天必须给完整日期。输出只由数字、时间、固定标签组成。解析失败返回非零码且不回显输入。新版本应重读这次窗口的全部数字行，不能在中间重排事件的原始编号。没有生成数时只会出现“未知”，不会把保存数拿来代替。

```sh
node adapter/import.mjs 2026-05-01 5 2026-05-01T16:00:08Z 1 < counters.txt > private-snapshot.json
```

需另接独立证明时直接调用 `checkpoint(counters, options)`。options 除 day、total、observedAt、revision 还可含 verification（count / source / at）、chapters（ids / source / at，章节编号从 0 起，chapterTotal 默认 11）、resource（state / source / at，可带 rate、used，单位 CU）、acceptance（by / source / at）。全部分段、保存、校验、章节和独立验收不缺时才接受验收；必须再有资源释放凭证才算收尾。无关任务使用通用契约，不要硬套这一适配器。

## 容量、交接与归档

每个窗口上限：100 个任务、2,500 条事件、规范化后 1,200,000 字节；任一达到 80% 即提示。单个任务还限制 64 步、24 个里程碑、40 条证据、16 个资源。按计划容量提前切窗：

1. 由所有者导出旧窗口；在私有空间核对哈希、任务与事件数，重新导入确认可读。
2. 等在途写入停止，固定最后版本。保留未完成任务的原始身份、尝试、独立证据、事件和资源状态。不能靠切窗绕过待保存、待验收或待释放。
3. 在独立授权的空数据库或新私有目标初始化新流，写入后比对交接清单，确认权限和读回再切换更新端。旧流只读留存，回退时先停新流写入，不能并行双写。
4. 当前 Worker **不自动删历史、不静默换流、不提供任意清库 API**。这是有界工作窗口，不是无限审计存储。多源合并仍受同一总上限约束。

R4 单条投递限定 `counter-feed`，保留旧版数据与旧事件。新协作任务保留 `dot-` 命名空间，传统整流入口不可新增或改写这一空间。历史中已采用该前缀的其他类型任务，应先评估已有名称，不通过改名假装是新记录。具体限定、窗口和接线见 [ACTIVITY.md](ACTIVITY.md)。
