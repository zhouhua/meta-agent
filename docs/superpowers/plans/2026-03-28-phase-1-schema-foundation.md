# Phase 1 Schema Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 Agent Forge 建立共享 `zod` schema 基础设施，并把 server、CLI、file-store 接到统一运行时校验上，同时保持现有 Web/CLI 闭环不回退。

**Architecture:** 新增 `core/schema.ts` 作为运行时 schema 唯一真相，`core/types.ts` 改为从 schema 推导类型。HTTP、CLI、磁盘 JSON 都先经 schema 校验后再进入现有 core 逻辑，从而在不改变现有 API 形状和 UI 行为的前提下收敛 Phase 1 边界。

**Tech Stack:** TypeScript, Zod, Express, Commander, Vitest, Vite

---

### Task 1: 安装依赖并用失败测试锁定 server 非法 payload 行为

**Files:**
- Modify: `package.json`
- Modify: `tests/web/api.test.ts`

- [ ] **Step 1: 写一个失败测试，覆盖非法 session payload 返回 400**

在 `tests/web/api.test.ts` 增加一个用例：`POST /sessions` 缺少 `goal` 时返回 `400` 且包含 `Invalid request payload`。

- [ ] **Step 2: 运行单测，确认它先失败**

Run: `npm test -- --run tests/web/api.test.ts`
Expected: 新增用例失败，因为当前 server 仍接受非法 payload。

- [ ] **Step 3: 安装 `zod` 依赖**

Run: `npm install zod`

Expected: `package.json` 和 lockfile 更新。

- [ ] **Step 4: 提交当前最小变更点前的本地状态检查**

Run: `npm test -- --run tests/web/api.test.ts`
Expected: 仍然失败，但失败原因应聚焦在新用例尚未实现。

### Task 2: 建立共享 schema 模块并从 schema 推导类型

**Files:**
- Create: `core/schema.ts`
- Modify: `core/types.ts`

- [ ] **Step 1: 写一个失败测试，约束类型/数据读取将使用共享 schema**

在 `tests/web/api.test.ts` 或后续 `tests/cli/cli.test.ts` 中准备会触发 schema 校验的用例，确保新模块不是死代码。

- [ ] **Step 2: 实现 `core/schema.ts`**

包含：

- 核心领域 schema：`SchemaField`、`ObjectSchema`、`PermissionPolicy`、`CapabilitySpec`、`InputBinding`、`AgentNode`、`AgentEdge`、`AgentPolicy`、`AgentSpec`、`CapabilityDraft`、`ValidationReport`、`GenerationSessionInput`、`GenerationSession`
- API request schema：`CreateSessionRequest`、`RefineSessionRequest`、`GenerateSessionRequest`、`ValidateAgentRequest`、`SimulateAgentRequest`、`ExportAgentRequest`
- 统一错误格式辅助函数

- [ ] **Step 3: 改造 `core/types.ts` 为 schema 推导类型**

保留现有导出名，避免全项目 import 面震荡。

- [ ] **Step 4: 运行相关测试确认没有类型或运行时回归**

Run: `npm test -- --run tests/web/api.test.ts tests/core/generation.test.ts`
Expected: 除尚未接线的校验用例外，其余通过。

### Task 3: 给 Express server 接入 request schema 校验

**Files:**
- Modify: `web/server/app.ts`
- Modify: `tests/web/api.test.ts`

- [ ] **Step 1: 扩展失败测试**

在 `tests/web/api.test.ts` 增加以下用例：

- `PUT /agents/:id` body 结构非法返回 `400`
- `POST /agents/:id/export` body 结构非法返回 `400`

- [ ] **Step 2: 运行 API 测试确认它们失败**

Run: `npm test -- --run tests/web/api.test.ts`
Expected: 新增非法 payload 用例失败。

- [ ] **Step 3: 在 `web/server/app.ts` 实现局部 schema 校验接线**

要求：

- 非法请求返回 `400`
- 保持已有成功返回体不变
- 保持已有 `404` 分支不变
- 路径参数与 body `id` 不一致的既有判断继续保留

- [ ] **Step 4: 重新运行 API 测试确认通过**

Run: `npm test -- --run tests/web/api.test.ts`
Expected: 全绿。

### Task 4: 给 CLI 和 file-store 接入 schema 校验

**Files:**
- Modify: `cli/create-cli.ts`
- Modify: `core/file-store.ts`
- Modify: `tests/cli/cli.test.ts`

- [ ] **Step 1: 写 CLI 失败测试**

在 `tests/cli/cli.test.ts` 增加：

- 非法 session JSON 被 `generate` 拒绝
- 非法 agent JSON 被 `validate` 拒绝

- [ ] **Step 2: 运行 CLI 测试确认先失败**

Run: `npm test -- --run tests/cli/cli.test.ts`
Expected: 新增用例失败。

- [ ] **Step 3: 在 `cli/create-cli.ts` 接入共享 schema**

要求：

- `generate` 读取 session 后先校验
- `validate`/`simulate`/`export` 读取 agent 后先校验
- 报错信息带文件上下文

- [ ] **Step 4: 在 `core/file-store.ts` 接入读盘 schema**

要求：

- `getSession`、`getAgent` 读取后返回归一化对象
- `listAgents` 继续返回已解析的 agent 列表

- [ ] **Step 5: 重新运行 CLI 测试确认通过**

Run: `npm test -- --run tests/cli/cli.test.ts`
Expected: 全绿。

### Task 5: 文档同步并做整体验证

**Files:**
- Modify: `README.md`

- [ ] **Step 1: 更新 README**

补充 `zod` schema 已成为共享运行时边界的一部分，并保持文案简洁。

- [ ] **Step 2: 运行完整测试**

Run: `npm test`
Expected: 全部通过。

- [ ] **Step 3: 运行完整构建**

Run: `npm run build`
Expected: CLI、Web、Server 构建全部通过。

- [ ] **Step 4: 记录剩余风险**

在最终交付说明中注明：

- 本步尚未引入 `ts-rest`
- `listAgents` 对损坏文件的策略仍偏严格
- 下一步应进入 contract wiring
