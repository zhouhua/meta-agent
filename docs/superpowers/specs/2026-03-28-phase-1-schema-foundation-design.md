# Agent Forge Phase 1 Step 1 Technical Specification

## Overview

这份规格定义 Agent Forge 路线图中 Phase 1 的第一个实现切片：先建立共享运行时 schema 基础设施，让 `zod` 成为核心领域对象和关键 IO 载荷的唯一运行时真相，同时保持当前 REST API 形状、CLI 用法和 Web 工作台行为不变。

当前代码库仍以 TypeScript interface 和手写 JSON 读写为主：

- [`core/types.ts`](/Users/zhouhua/work/meta-agent/core/types.ts) 只提供静态类型
- [`web/server/app.ts`](/Users/zhouhua/work/meta-agent/web/server/app.ts) 直接信任请求体
- [`cli/create-cli.ts`](/Users/zhouhua/work/meta-agent/cli/create-cli.ts) 直接读取并使用 JSON
- [`core/file-store.ts`](/Users/zhouhua/work/meta-agent/core/file-store.ts) 对磁盘数据没有结构校验

这一步不直接引入完整 `ts-rest` 前后端 contract client，而是先把 schema 基础打稳，为后续 contract 化提供统一数据真相。

## Problem Statement

当前实现有三个结构性问题：

1. 静态类型不等于运行时校验。只要 JSON 来自文件、HTTP 或未来的插件输入，TypeScript interface 就无法阻止脏数据进入系统。
2. 前后端和 CLI 共享的是“名字相同的结构”，不是“同一个运行时 contract”。随着后续 Phase 1 推进，漂移风险会越来越大。
3. 持久化层缺少兼容性边界。现有 `.agent-forge-data/` 中的会话和 agent JSON 一旦字段缺失或污染，系统行为会变得不可预测。

如果不先解决这些问题，后续引入 `ts-rest`、Jotai、React Flow 和 runtime 适配层时，边界会继续模糊，调试和兼容成本会持续上升。

## Goals And Non-Goals

### Goals

- 建立共享 `zod` schema 模块，覆盖核心领域对象与关键请求/响应载荷
- 让 Web server 在入口处校验关键 request body，并对非法输入返回稳定错误
- 让 CLI 在读取 session/agent JSON 后先做 schema 校验，再进入核心逻辑
- 让 file store 在读取持久化 JSON 时走兼容性解析，尽量接受现有存量数据
- 保持现有 REST path、成功响应形状和 Web UI 行为不变
- 为下一步引入 `ts-rest` contract 做准备，避免重复定义 schema

### Non-Goals

- 本步骤不改 REST endpoint 路径
- 本步骤不重写 `web/src/App.tsx`
- 本步骤不引入 Tailwind、shadcn/ui、Jotai、React Flow、AI SDK 或 Mastra
- 本步骤不做 graph 业务逻辑重构
- 本步骤不要求把所有响应都立即 schema 化，只覆盖核心闭环和高风险入口

## Solution Design

### High-Level Architecture

新增一个共享 schema 模块，作为运行时数据入口的唯一校验层：

1. `core/schema.ts` 定义核心领域 schema 与派生类型
2. Server 和 CLI 在边界处调用 `parse`/`safeParse`
3. `core/file-store.ts` 读取磁盘 JSON 时统一走 schema 解析
4. 现有 core 业务逻辑继续消费类型安全的数据对象，不必感知来源差异

整体调用关系如下：

`HTTP/CLI/File JSON -> zod schema -> typed domain object -> core logic`

### Schema Scope

首批 schema 只覆盖当前闭环中最关键的数据结构：

- `SchemaField`
- `ObjectSchema`
- `PermissionPolicy`
- `CapabilitySpec`
- `InputBinding`
- `AgentNode`
- `AgentEdge`
- `AgentPolicy`
- `AgentSpec`
- `CapabilityDraft`
- `ValidationReport`
- `GenerationSessionInput`
- `GenerationSession`
- 与当前 API 对应的关键 payload：
  - `CreateSessionRequest`
  - `RefineSessionRequest`
  - `GenerateSessionRequest`
  - `UpsertAgentRequest`
  - `ValidateAgentRequest`
  - `SimulateAgentRequest`
  - `ExportAgentRequest`

### Type Ownership

类型归属要从“手写 interface”转向“schema 推导类型”：

- `core/schema.ts` 负责定义运行时 schema
- `core/types.ts` 负责导出 `z.infer` 推导后的类型别名，尽量保持现有 import 面不变

这样可以让现有业务代码最小扰动地迁移，同时减少双份定义继续漂移。

### Compatibility Strategy

Phase 1 的首要约束是兼容现有存量数据，因此 schema 设计采用“兼容优先”策略：

- 对可选字段保持宽松，例如：
  - `required`
  - `config`
  - `requires`
  - `allowedNext`
  - `allowedPrevious`
  - `examples`
  - `templateId`
- 对对象字段使用合理默认值或补齐逻辑，例如：
  - `clarifications` 默认空数组
  - `policy.deniedPermissions` 默认空数组
- 对 `.agent-forge-data` 中已有 JSON，优先通过解析层做归一化，而不是强行报错
- 对用户主动提交的 HTTP/CLI 输入，校验失败要明确返回错误，而不是静默修正

兼容规则的核心原则是：

- “读旧数据”优先兼容
- “收新数据”优先严格

### Server Boundary

[`web/server/app.ts`](/Users/zhouhua/work/meta-agent/web/server/app.ts) 中以下入口会先做 schema 校验：

- `POST /sessions`
- `POST /sessions/:id/refine`
- `POST /sessions/:id/generate`
- `PUT /agents/:id`
- `POST /agents/:id/validate`
- `POST /agents/:id/simulate`
- `POST /agents/:id/export`

校验失败时：

- 返回 HTTP `400`
- 返回 JSON 形状：

```json
{
  "error": "Invalid request payload",
  "details": ["goal: Required"]
}
```

这一步不引入统一错误中间件，避免改动过大；先在局部 handler 中复用一个轻量校验辅助函数。

### CLI Boundary

[`cli/create-cli.ts`](/Users/zhouhua/work/meta-agent/cli/create-cli.ts) 中以下输入在使用前需要校验：

- `generate` 的 session 文件
- `validate` 的 agent 文件
- `simulate` 的 agent 文件
- `export` 的 agent 文件

CLI 校验失败时直接抛错并退出，让错误信息指向具体文件和字段。

`init` 命令输出的 starter session 也应由共享 schema 保证与 server 预期一致。

### Persistence Boundary

[`core/file-store.ts`](/Users/zhouhua/work/meta-agent/core/file-store.ts) 的 `getSession`、`getAgent` 和 `listAgents` 会在读盘后调用共享 schema：

- 成功解析：返回归一化后的对象
- 兼容失败：对单个损坏文件抛出可诊断错误
- `listAgents` 对损坏文件的策略应尽量不影响其他 agent 列表项，可记录并跳过，或抛出明确错误；初版推荐抛出，避免静默吞错

如果实现上发现 `listAgents` 因单文件损坏导致整个 Recent Agents 不可用，再在下一步补“跳过坏文件”的温和策略。

## File-Level Plan

### Create

- [`core/schema.ts`](/Users/zhouhua/work/meta-agent/core/schema.ts)
- [`docs/superpowers/plans/2026-03-28-phase-1-schema-foundation.md`](/Users/zhouhua/work/meta-agent/docs/superpowers/plans/2026-03-28-phase-1-schema-foundation.md)

### Modify

- [`core/types.ts`](/Users/zhouhua/work/meta-agent/core/types.ts)
- [`core/file-store.ts`](/Users/zhouhua/work/meta-agent/core/file-store.ts)
- [`web/server/app.ts`](/Users/zhouhua/work/meta-agent/web/server/app.ts)
- [`cli/create-cli.ts`](/Users/zhouhua/work/meta-agent/cli/create-cli.ts)
- [`tests/web/api.test.ts`](/Users/zhouhua/work/meta-agent/tests/web/api.test.ts)
- [`tests/cli/cli.test.ts`](/Users/zhouhua/work/meta-agent/tests/cli/cli.test.ts)
- [`README.md`](/Users/zhouhua/work/meta-agent/README.md)

## Testing Strategy

### Core Validation Coverage

- 新增 schema 单元测试不是本步必选项，优先通过 API/CLI/file-store 测试覆盖真实使用路径
- 若 schema 复杂度上升，可在下一提交补独立 schema test

### API Tests

在 [`tests/web/api.test.ts`](/Users/zhouhua/work/meta-agent/tests/web/api.test.ts) 增加：

- `POST /sessions` 缺少 `goal` 返回 `400`
- `PUT /agents/:id` 中 body `id` 与路径参数不一致仍返回现有 `400`
- `PUT /agents/:id` 中 body 结构非法时返回新的 `400`
- `POST /agents/:id/export` 非法 body 返回 `400`

### CLI Tests

在 [`tests/cli/cli.test.ts`](/Users/zhouhua/work/meta-agent/tests/cli/cli.test.ts) 增加：

- `generate` 读取非法 session JSON 时失败
- `validate`/`simulate`/`export` 读取非法 agent JSON 时失败

### Regression Safety

现有以下测试必须保持通过：

- [`tests/web/api.test.ts`](/Users/zhouhua/work/meta-agent/tests/web/api.test.ts)
- [`tests/web/app.test.tsx`](/Users/zhouhua/work/meta-agent/tests/web/app.test.tsx)
- [`tests/core/generation.test.ts`](/Users/zhouhua/work/meta-agent/tests/core/generation.test.ts)

## Rollout And Verification

本步骤完成后的最低验收标准：

- `npm test` 通过
- `npm run build` 通过
- Web 工作台仍可生成、编辑、校验、保存、导出
- CLI `init|generate|validate|simulate|export` 仍可执行

建议人工冒烟一次：

1. 用 example 或 brief 生成 agent
2. 编辑 graph
3. 校验
4. 保存
5. 导出

## Risks

### Risk 1: Schema 过严导致旧数据无法读取

缓解：

- 优先对读盘路径做兼容性 schema
- 对新输入严格，对旧数据宽松
- 优先把默认值与可选字段放在读取边界，而不是散落在业务逻辑里

### Risk 2: 入口校验改变测试或 UI 的错误分支

缓解：

- 不改成功响应形状
- 只在非法输入时新增 `400` 分支
- 保持已有 `404`、`200`、`201` 分支行为不变

### Risk 3: `core/types.ts` 与 schema 双写继续漂移

缓解：

- 让 `core/types.ts` 只保留 schema 推导类型
- 后续新增结构时默认先写 schema，再导出类型

## Open Questions

- `listAgents()` 对损坏单文件应抛错还是跳过，初版先保持显式失败，必要时下一提交细化
- `ValidationReport` 和 export bundle 的响应 schema 是否在本步完整收口，还是仅覆盖 request body；初版优先覆盖 request 和高风险 domain object

## References

- [`core/types.ts`](/Users/zhouhua/work/meta-agent/core/types.ts)
- [`core/file-store.ts`](/Users/zhouhua/work/meta-agent/core/file-store.ts)
- [`web/server/app.ts`](/Users/zhouhua/work/meta-agent/web/server/app.ts)
- [`cli/create-cli.ts`](/Users/zhouhua/work/meta-agent/cli/create-cli.ts)
- [`tests/web/api.test.ts`](/Users/zhouhua/work/meta-agent/tests/web/api.test.ts)
- [`tests/web/app.test.tsx`](/Users/zhouhua/work/meta-agent/tests/web/app.test.tsx)
- [`tests/core/generation.test.ts`](/Users/zhouhua/work/meta-agent/tests/core/generation.test.ts)
