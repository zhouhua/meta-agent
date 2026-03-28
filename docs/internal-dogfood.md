# Agent Forge Internal Dogfood

## 启动

```bash
npm install
npm run dev:server
npm run dev:web
```

## 推荐演示流程

1. 点击 `Load Research Example` 或 `Load Review Example`
2. 点击 `Generate Agent`
3. 在 graph 画布里拖拽节点，或在右侧 Inspector 调整能力、输入绑定和边
4. 点击 `Validate Graph`
5. 根据节点和边上的错误提示修复问题
6. 校验通过后点击 `Export Agent`

## 两个稳定样例

- `Research Example`：研究与摘要流程
- `Review Example`：带审批门控的分析流程

## 说明

- 最近保存的 agent 会显示在 `Recent Agents`
- 本地数据保存在 `.agent-forge-data/`
- 若导出被阻止，先完成一次无错误校验
