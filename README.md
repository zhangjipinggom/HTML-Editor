# HTML Editor — AI 辅助 HTML 编辑器

<img width="960" alt="screenshot" src="https://github.com/user-attachments/assets/ba160f55-fc39-400b-beaa-3d77ae89bff2" />

一个基于 React + CodeMirror 6 的可视化 HTML 编辑器，支持**实时预览**、**点击选取元素**、**自然语言 AI 修改**，通过分离的 Node.js 代理服务器调用 Claude/OpenAI 模型。

---

## 目录

- [懒人用法（给非开发者）](#懒人用法给非开发者)
- [功能](#功能)
- [技术栈](#技术栈)
- [快速开始](#快速开始)
- [架构](#架构)
- [项目结构](#项目结构)
- [给 Agent 的开发指引](#给-agent-的开发指引)
- [配置](#配置)
- [依赖](#依赖)
- [English Version](#english-version)

---

## 懒人用法（给非开发者）

把这个项目下载下来，丢给 Claude Code 让它帮你本地部署好就行。需要启动两个服务：

1. **代理服务器** — port 8787
2. **Vite 前端开发服务器** — port 5173

因为涉及大模型调用，需要给一下 API Key。你也可以直接让大模型把 Key 写到 `settings.json` 里共用。

---

## 功能

- **分屏编辑** — 左侧 CodeMirror 6 代码编辑，右侧 iframe 沙箱实时预览，支持纯编辑 / 纯预览 / 分屏三种布局
- **可视化元素选取** — 在预览区点击任意 DOM 元素，自动计算 CSS 选择器并高亮定位源码行
- **AI 辅助修改** — 用自然语言描述修改需求（如"把这个按钮改成红色"），AI 返回修改后的 outerHTML，支持 diff 对比、属性变更检测、接受/拒绝
- **撤销/重做** — 50 步操作历史栈
- **本地代理服务器** — Node.js 代理负责静态资源托管 + API 密钥管理 + 跨域请求转发
- **资源目录** — 指定 HTML 文件所在目录，代理自动向上搜索并托管引用的 CSS/JS/图片，实现完整预览

---

## 技术栈

| 层 | 技术 | 说明 |
|---|---|---|
| **前端框架** | React 19 + TypeScript 6 | 函数组件 + Hooks，严格类型 |
| **构建** | Vite 8 | ESM 原生开发，秒级 HMR |
| **代码编辑器** | CodeMirror 6 | 模块化架构，按需引入 state/view/language/lang-html/commands/history |
| **AI Diff** | `diff` (jsdiff) | 字符级差异计算，用于 AI 修改前后的对比展示 |
| **HTML 清理** | DOMPurify | 预览前对 HTML 做白名单消毒，防止 XSS |
| **代理后端** | Node.js `http` 原生模块 | 零依赖，CommonJS（`proxy/server.cjs`） |
| **Worker 变体** | Cloudflare Worker | ES Module 语法，可部署到 Cloudflare（`proxy/worker.js`） |
| **AI 模型** | DeepSeek (Claude 兼容) / OpenAI Codex | 通过代理统一转发，前端无感知 |
| **Lint** | ESLint 10 flat config | TypeScript + React Hooks + React Refresh |

---

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 配置 API Key

项目需要至少一个 AI 服务的 API Key。设置环境变量：

```bash
# Windows PowerShell
$env:CLAUDE_API_KEY="your-deepseek-or-claude-api-key"

# Linux / macOS
export CLAUDE_API_KEY="your-deepseek-or-claude-api-key"
```

默认使用 DeepSeek 的 Claude 兼容接口（`api.deepseek.com/anthropic`），无需科学上网。也可通过环境变量切换：

- `CLAUDE_BASE_URL` — 自定义 Claude 兼容 API 地址
- `OPENAI_API_KEY` — 使用 OpenAI Codex 时需要

### 3. 启动代理服务器

```bash
node proxy/server.cjs
```

默认监听 `http://localhost:8787`，启动后会输出端点信息。

### 4. 启动前端开发服务器

```bash
npm run dev
```

浏览器打开 Vite 打印的地址（默认 `http://localhost:5173`）。

### 5. 使用

1. 点击 **Open** 打开本地 HTML 文件，或直接在编辑器中编写
2. 在 **Dir** 输入框中填入 HTML 文件所在的**目录路径**（如 `C:\my-project\`），这样预览区才能加载相对路径的 CSS/JS/图片
3. 工具栏可切换 **Split（分屏）/ Code（仅代码）/ Preview（仅预览）**
4. 在预览区**点击**元素选中它，编辑器会高亮对应源码行
5. 在底部 AI 面板输入修改指令，点击 **Send**，查看 diff 后决定 **Accept（接受）** 或 **Reject（拒绝）**

---

## 架构

```
浏览器 (React SPA)
┌──────────────────────────────────────────────────────┐
│  Toolbar (文件/布局/撤销/代理URL/资源目录)              │
├──────────────────────┬───────────────────────────────┤
│  EditorPanel         │  PreviewPanel                  │
│  CodeMirror 6        │  iframe (sandbox)              │
│  HTML 源码编辑        │  实时渲染 + 点击选取            │
│  onChange → App      │  postMessage → App             │
├──────────────────────┴───────────────────────────────┤
│  AIPanel                                             │
│  指令输入 → callAI() → diff → 接受/拒绝 → applyChange │
└──────────────────────┬───────────────────────────────┘
                       │ POST /api/ai
                       ▼
       代理服务器 (Node.js, port 8787)
┌──────────────────────────────────────────────────────┐
│  POST /api/set-dir   设定静态文件根目录                │
│  POST /api/ai        转发 AI 请求到 Claude/Codex      │
│  GET  /*             静态文件托管（向上搜索 6 层）      │
│  注入选取脚本        HTML 文件自动注入元素选择 JS      │
└──────────────────────┬───────────────────────────────┘
                       │
                       ▼
     DeepSeek Claude API 或 OpenAI Codex API
```

### 数据流

1. 用户在 EditorPanel 编辑 HTML → `handleChange` → `App.setHtml()` + 推入历史栈
2. 用户在预览区点击元素 → iframe 内 JS 计算 CSS selector → `postMessage` → `App.setSelectedElement()`
3. 用户提交 AI 指令 → 构造 `{ html, selector, elementInfo, instruction }` → `callAI()` → 代理转发
4. 代理构建 system prompt（只修改目标元素、只返回 outerHTML）、截断 HTML 至 8000 字符 → 调用 AI API
5. AI 返回原始文本 → 代理 `extractHTML()` 去除 markdown 包裹 → 返回 `{ ok: true, data: outerHTML }`
6. 前端 `computeDiff()` 做字符 diff → AIPanel 显示 diff 对比 + 属性变更警告
7. 用户接受 → `applyChange()` 用 DOMParser 在原文档中定位元素 → `replaceWith()` 替换 → 序列化回 HTML → `App.setHtml()`

### AI 修改原理

**不是让 AI 重写整个文档，而是只修改目标元素的 outerHTML。** 流程如下：

1. 前端构造精确的 CSS Selector（优先 id → class → nth-of-type 路径）
2. 将当前元素的 outerHTML 和选择器一起发给 AI
3. AI 只返回该元素的**修改后 outerHTML**
4. 前端用 DOMParser 解析完整 HTML → `querySelectorAll(selector)` 定位目标 → `replaceWith()` 替换 → 序列化

这样做的好处：

- 减少 token 消耗（只传 8000 字符）
- 避免 AI 无意修改文档其他部分
- diff 只影响单个元素，风险可控

### 选择器计算策略

源码 `src/utils/selector.ts` 和代理注入脚本的 `computeSelector()`：

1. 如果有 `id` → 直接用 `#id`
2. 否则，尝试 `tag.class1.class2`，检查是否全局唯一
3. 否则，从元素向上构建路径 `tag:nth-of-type(n) > parent-tag:nth-of-type(m) > ...`
4. 源码行号映射：根据 outerHTML 在完整 HTML 中的位置反查行号

---

## 项目结构

```
├── index.html              # Vite 入口 HTML
├── package.json            # 依赖与脚本
├── vite.config.ts          # Vite 配置
├── tsconfig.json           # TypeScript 项目引用根
├── tsconfig.app.json       # 浏览器端 TS 配置
├── tsconfig.node.json      # Node 端 TS 配置（仅 vite.config）
├── eslint.config.js        # ESLint flat config
│
├── proxy/                  # 代理服务器（独立进程，不进前端 bundle）
│   ├── server.cjs          # Node.js HTTP 代理 + 静态托管
│   └── worker.js           # Cloudflare Worker 变体
│
├── src/
│   ├── main.tsx            # React 挂载入口
│   ├── App.tsx             # 根组件：状态管理 + 布局编排
│   ├── App.css             # 布局样式
│   ├── index.css           # CSS 变量 + 暗色主题 + reset
│   │
│   ├── components/
│   │   ├── Toolbar.tsx     # 工具栏
│   │   ├── EditorPanel.tsx # CodeMirror 编辑器
│   │   ├── PreviewPanel.tsx# iframe 预览 + postMessage 通信
│   │   └── AIPanel.tsx     # AI 指令 + diff 对比 + 接受/拒绝
│   │
│   ├── hooks/              # 自定义 Hooks（预留）
│   │
│   ├── types/
│   │   └── index.ts        # 全局类型定义
│   │
│   └── utils/
│       ├── proxy.ts        # AI API 调用客户端
│       ├── ai.ts           # diff 计算、响应验证、DOM 替换
│       ├── sanitize.ts     # DOMPurify 消毒配置
│       └── selector.ts     # CSS 选择器与源码行映射
│
└── dist/                   # 生产构建产物
```

---

## 给 Agent 的开发指引

如果你的 Code Agent 需要修改此项目，以下是关键约束和入口点：

### 入口文件

| 改什么 | 改哪里 |
|---|---|
| 修改编辑器行为 | `src/components/EditorPanel.tsx` |
| 修改预览交互 | `src/components/PreviewPanel.tsx` |
| 修改 AI 面板 / Diff | `src/components/AIPanel.tsx` |
| 修改 AI 调用逻辑 | `src/utils/proxy.ts`（前端）、`proxy/server.cjs`（后端 prompt 构造） |
| 修改元素选择逻辑 | `src/utils/selector.ts` |
| 新增类型 | `src/types/index.ts` |
| 修改全局布局 | `src/App.tsx` + `src/App.css` |
| 修改样式主题 | `src/index.css`（CSS 变量定义） |

### 架构约束

- **代理服务器是独立进程**，修改 `proxy/server.cjs` 后需要手动重启。它不进 Vite 的 HMR 循环
- **`proxy/worker.js` 和 `server.cjs` 的模型名可能不一致**，修改一个时需要同步另一个
- **前端通过 `POST /api/ai` 与代理通信**，接口契约在 `src/types/index.ts` 的 `AIPayload` 和 `ProxyResponse`
- **AI 必须只返回 outerHTML**，不能返回整个文档 — 这是核心假设，修改 prompt 时不要打破
- **代理在 HTML 中注入元素选取脚本 (`SELECTION_SCRIPT`)**，如果修改注入逻辑，注意不要破坏 postMessage 通信
- **预览区在 iframe 中以 `srcdoc` 渲染**，经过 DOMPurify 消毒，修改消毒规则时注意不要引入 XSS 风险
- **撤销/重做是 App 级的状态**，最多 50 步，`historyRef` 的闭包细节重构时要小心

### API Key 安全

- **API Key 通过环境变量传入**：`CLAUDE_API_KEY`、`OPENAI_API_KEY`
- **永远不要在源码中硬编码 API Key** — 包括默认值
- 如果新增 AI 提供商，沿用 `proxy/server.cjs` 顶部的环境变量模式

---

## 配置

| 环境变量 | 说明 | 默认值 |
|---|---|---|
| `CLAUDE_API_KEY` | Claude/DeepSeek API Key | 空（必须设置） |
| `CLAUDE_BASE_URL` | Claude 兼容 API 地址 | `https://api.deepseek.com/anthropic` |
| `OPENAI_API_KEY` | OpenAI API Key | 空（可选） |

环境变量传递给 `proxy/server.cjs`，前端不直接持有 API Key。

---

## 依赖

- **React 19** — UI 框架
- **CodeMirror 6** — 代码编辑器（按需引入模块）
- **jsdiff** — 字符级 diff 计算
- **DOMPurify** — HTML 安全消毒
- **Vite 8** — 构建工具
- **TypeScript 6** — 类型安全
- **Node.js** — 代理服务器运行时（不依赖 Express 等框架，纯 `http` 模块）

---

## English Version

# HTML Editor — AI-Powered HTML Editor

<img width="960" alt="screenshot" src="https://github.com/user-attachments/assets/ba160f55-fc39-400b-beaa-3d77ae89bff2" />

A visual HTML editor built with React + CodeMirror 6, featuring **live preview**, **click-to-select elements**, and **natural-language AI editing** via a standalone Node.js proxy server that relays requests to Claude/OpenAI models.

### Quick Start for Non-Developers

Download the project and hand it to Claude Code — it will set up both services locally for you:

1. **Proxy server** — port 8787
2. **Vite dev server** — port 5173

You'll need to provide an API key for the AI model. You can also have the LLM write the key into `settings.json` to share across projects.

### Features

- **Split-pane editing** — CodeMirror 6 on the left, sandboxed iframe preview on the right. Switch between split / code-only / preview-only layouts
- **Visual element selection** — Click any element in the preview to auto-compute its CSS selector and highlight the corresponding source line
- **AI-assisted editing** — Describe changes in natural language (e.g. "make this button red"); AI returns the modified outerHTML with character-level diff, attribute change detection, and accept/reject
- **Undo/redo** — 50-step history stack
- **Local proxy server** — Node.js proxy handles static resource hosting, API key management, and CORS forwarding
- **Resource directory** — Point to the HTML file's directory and the proxy auto-resolves relative CSS/JS/images via upward search

### Tech Stack

| Layer | Technology | Notes |
|---|---|---|
| **Frontend** | React 19 + TypeScript 6 | Function components + Hooks, strict typing |
| **Build** | Vite 8 | Native ESM dev server, sub-second HMR |
| **Editor** | CodeMirror 6 | Modular — state/view/language/lang-html/commands/history |
| **Diff** | `diff` (jsdiff) | Character-level diff for AI change comparison |
| **Sanitizer** | DOMPurify | Allowlist-based HTML sanitization before preview |
| **Proxy** | Node.js `http` (zero deps) | CommonJS (`proxy/server.cjs`) |
| **Worker** | Cloudflare Worker | ESM variant (`proxy/worker.js`) |
| **AI** | DeepSeek (Claude-compatible) / OpenAI Codex | Unified proxy, zero frontend awareness |
| **Lint** | ESLint 10 flat config | TypeScript + React Hooks + React Refresh |

### Getting Started

```bash
# 1. Install dependencies
npm install

# 2. Set API key
export CLAUDE_API_KEY="your-key"        # Linux/macOS
$env:CLAUDE_API_KEY="your-key"          # Windows PowerShell

# 3. Start proxy server (terminal 1)
node proxy/server.cjs                    # → http://localhost:8787

# 4. Start dev server (terminal 2)
npm run dev                              # → http://localhost:5173
```

Environment variables:

| Variable | Description | Default |
|---|---|---|
| `CLAUDE_API_KEY` | Claude/DeepSeek API key | Required |
| `CLAUDE_BASE_URL` | Claude-compatible API base URL | `https://api.deepseek.com/anthropic` |
| `OPENAI_API_KEY` | OpenAI API key | Optional |

### Architecture

```
Browser (React SPA)
┌──────────────────────────────────────────────────────┐
│  Toolbar (file/layout/undo/proxy URL/resource dir)    │
├─────────────────────┬────────────────────────────────┤
│  EditorPanel        │  PreviewPanel                   │
│  CodeMirror 6       │  iframe (sandbox)               │
│  HTML source edit   │  Live render + click-to-select  │
│  onChange → App     │  postMessage → App              │
├─────────────────────┴────────────────────────────────┤
│  AIPanel                                             │
│  Prompt → callAI() → diff → accept/reject → apply    │
└─────────────────────┬────────────────────────────────┘
                      │ POST /api/ai
                      ▼
       Proxy Server (Node.js, port 8787)
┌──────────────────────────────────────────────────────┐
│  POST /api/set-dir   Set static file root             │
│  POST /api/ai        Forward to Claude/Codex          │
│  GET  /*             Static files (upward search x6)  │
│  Inject script       Selection JS injected into HTML  │
└─────────────────────┬────────────────────────────────┘
                      │
                      ▼
    DeepSeek Claude API  or  OpenAI Codex API
```

### How AI Editing Works

Rather than having the AI rewrite the entire document, the system targets only the selected element:

1. Frontend computes a precise CSS selector (id → class → nth-of-type path)
2. Sends the element's current outerHTML + selector + instruction to the AI
3. AI returns only the **modified outerHTML** of that single element
4. Frontend parses the full document with DOMParser, locates the target via `querySelectorAll()`, calls `replaceWith()`, and re-serializes

This approach minimizes token usage (HTML truncated to 8000 chars), prevents unintended changes to other parts of the document, and keeps diffs scoped to a single element.

### Project Structure

See the [project structure diagram above](#项目结构).

### Guidelines for Coding Agents

| To change... | Edit... |
|---|---|
| Editor behavior | `src/components/EditorPanel.tsx` |
| Preview interaction | `src/components/PreviewPanel.tsx` |
| AI panel / diff | `src/components/AIPanel.tsx` |
| AI call logic | `src/utils/proxy.ts` (frontend), `proxy/server.cjs` (prompt construction) |
| Element selection | `src/utils/selector.ts` |
| Types | `src/types/index.ts` |
| Layout | `src/App.tsx` + `src/App.css` |
| Theme | `src/index.css` (CSS custom properties) |

**Key constraints:**

- The proxy server runs as an independent process — restart it manually after changes (no HMR)
- Keep `proxy/worker.js` and `proxy/server.cjs` model names in sync
- Frontend-proxy contract: `AIPayload` → `ProxyResponse` (see `src/types/index.ts`)
- AI must return **only outerHTML**, never the full document
- The proxy injects `SELECTION_SCRIPT` into HTML files — don't break the postMessage protocol
- Previews render in a sandboxed iframe via `srcdoc`, sanitized by DOMPurify
- Undo/redo is app-level state (max 50 steps) — be careful with `historyRef` closures

### Security

- API keys are passed via environment variables only: `CLAUDE_API_KEY`, `OPENAI_API_KEY`
- Never hardcode API keys in source code
- Follow the env-var pattern at the top of `proxy/server.cjs` for any new AI providers
