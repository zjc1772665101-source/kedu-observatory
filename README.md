# 刻度 · Kèdù Observatory

> 面向 AI 代理协作与长时任务追踪的私有任务观察台、双向原话协作面板与 OpenAI MCP Events 自动唤醒中继。  
> 兼具 WebGL2 液态玻璃折射材质、12 种程序化动态 ASCII 画境与原生全屏 PWA 体验。

## R80

- 对话支持图片，发送结果与界面刷新分开处理；首页对话和任务对话保持独立。
- 外观工坊加入五套浅色、五套低饱和深色光境，以及纯色、渐变和程序化艺术壁纸。
- 空分组不再显示上一个任务的详情；「我的标记」统一使用毛玻璃下拉菜单。

[操作指南与离线体验](apps/observatory/README.md) · 旧版自托管实例如尚未启用图片，需要应用随附的 `0021_chat_images.sql`；无需修改中继。

## 架构概览

```text
kedu-observatory/
├── apps/
│   └── observatory/       # Cloudflare Worker / ChatGPT Sites 私有站点（前端 + D1 迁移 + MCP 工具 + PWA）
└── services/
    └── wake-relay/        # 独立 Node.js 自动唤醒中继（OpenAI MCP Events 回调签名与防 SSRF 投递）
```

### 核心特性

- **证据分离的任务观测台**：严格区分任务派发、实证进展、落盘保存、独立验收、计费资源回收与个人标记，不捏造完成率，不混淆确认时刻与记录更新时刻。
- **零正文出站的秒级自动唤醒（MCP Events）**：
  - 网页留言落库后通过持久 `wake_outbox` 与幂等事件 ID 仅推送**无正文消息引用**至受保护中继；
  - `services/wake-relay` 按 [OpenAI MCP Events 规范](https://developers.openai.com/plugins/build/mcp-events#verify-the-callback) 动态解析 DNS、校验公网 IP、直连已验证 IP 并保留 TLS SNI 主机名、禁止重定向，以 Standard Webhooks / HMAC-SHA256 签名投递 `kedu.message_ready`；
  - 协调方会话自动唤醒后，再通过已认证的所有者 MCP 工具拉取原文并回写原条。
- **双入口简洁沟通 & 原话分栏**：
  - 顶栏「与洛对话」负责全局沟通；
  - 任务内「协作」Tab 默认直走原话通道（单条上限 8,000 UTF-8 字节，支持换行与一键快捷追问），支持将「协调方回复」与「转发的子代理原话」分栏呈现，并把历史核查记录融合在同一条最新置顶的流里。
- **轻量高性能液态玻璃与 ASCII 画境**：
  - 支持 6 套低饱和材质、12 种程序化 Canvas ASCII 绘法、18 个图案、自定义壁纸与液态玻璃折射；
  - 内置帧预算渐进挂载、WebGL2 零重复纹理上传、滚动期 DOM 快照冻结、弹窗自动停跑与零堆分配热循环优化。
- **标准 PWA 全屏应用**：
  - 提供所有者鉴权保护的 `/manifest.webmanifest`（`display: standalone`）与高清图标，手机浏览器点击「添加到主屏幕 / 安装」即可变成无地址栏独立 App。
  - 如需替换自定义桌面图标，覆盖 `apps/observatory/src/assets/app-icon-192.png` 与 `app-icon-512.png` 后重新构建即可。

---

## 快速开始

### 1. 构建与测试主站（`apps/observatory`）

需要 Node.js 24+（本版使用 24.24.0 验证，无需额外依赖）：

```bash
cd apps/observatory
npm run build
npm test
```

构建将生成：
- `dist/index.html`：完全零联网的离线单文件体验版
- `dist/server/index.js`：私有 Worker 服务包（配合 `drizzle/*.sql` D1 迁移）
- `qa/preview.html`：本地预览版

部署到私有 Sites 时，参考 `apps/observatory/.openai/hosting.example.json` 创建本地 `.openai/hosting.json`（已被 `.gitignore` 忽略，请勿提交真实项目 ID 或密钥）。

### 2. 运行与测试自动唤醒中继（`services/wake-relay`）

```bash
cd services/wake-relay
npm test
```

生产部署示例见 `services/wake-relay/deploy/`（包含 `systemd` 最小权限单元、`nginx` 限流片段模板与基于一次性 RSA-OAEP-256 + AES-256-GCM 密文信封的 `import-sealed.mjs` 密钥安全导入工具）。

---

## 安全设计边界

- 本仓库不包含任何真实域名、项目 ID、密钥、私钥或用户数据。
- 所有写入、读取与 PWA 资源均要求私有所有者身份校验与同源防 CSRF 校验；不开放匿名公网入口。
- 自动唤醒中继默认仅绑定 `127.0.0.1`，运行时状态加密/受限存储，日志仅输出路径 SHA-256，不输出明文凭据、回调地址或原始认证路由。

## 开源致谢

- 光学折射与液态玻璃引擎基于 Bilal Abdullah Gürşen 的 `liquid-glass`（MIT，见 `apps/observatory/vendor/LICENSE`）
- 图标基于 Lucide / Feather（ISC / MIT）
- 本项目新增代码采用 MIT License。
