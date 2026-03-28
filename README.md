# Agent Forge

Agent Forge 是一个面向 AI 工程师的 agent 设计生成台。它把 `原子能力`、`模板经验` 和 `受约束自由生成` 组合在一起，产出可校验、可干跑、可导出的 agent 规格。

## 当前能力

- `core`：能力注册、模板目录、模型插件、JSON 持久化、生成、校验、模拟、导出
- `plugins`：内置能力、模板、模型插件
- `cli`：`forge init|generate|validate|simulate|export`
- `web`：共享 core 的 API、本地图画布、schema 驱动绑定编辑、校验高亮与导出 gate
- `schema`：共享 `zod` 运行时 schema，统一 CLI、Web API 与持久化边界校验
- `examples`：三类工具型工作流样例

## 推荐工作流

1. 在 Web 中输入 brief，或导入 `examples`
2. 生成 agent graph
3. 在画布里拖拽节点、编辑绑定、连边、自动布局
4. 运行校验并修复错误
5. 导出 agent bundle

本地保存的 session 与 agent 会写入 `.agent-forge-data/`。

## 运行

```bash
npm install
npm test
npm run dev:server
npm run dev:web
```

## CLI 示例

```bash
npm run cli -- init
npm run cli -- generate --input examples/research.session.json --model baseline-planner --output tmp/generated.json
npm run cli -- generate --input examples/review.session.json --model review-optimizer --output tmp/review-agent.json
npm run cli -- validate --input tmp/generated.json
npm run cli -- simulate --input tmp/generated.json --goal "Research safe agent design"
npm run cli -- export --input tmp/generated.json --output tmp/exported-agent
```

## Web API

```text
GET  /examples
GET  /models
GET  /agents
GET  /agents/:id
PUT  /agents/:id
```

## 内部使用

内部狗粮路径请看 [docs/internal-dogfood.md](/Users/zhouhua/work/meta-agent/docs/internal-dogfood.md)。
