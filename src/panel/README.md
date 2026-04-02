# src/panel

## 职责
扩展侧边栏 UI（React）。负责触发页面扫描、执行选择题规则、主观题生成/回填、卡密激活和设置管理。

## 关键文件
- `App.tsx`：主界面与交互状态管理。
- `main.tsx`：React 挂载入口。
- `styles.css`：面板样式。

## 对外依赖
- `src/shared/message.ts`：向 background/content 发送消息。
- `src/types.ts`：共享类型定义。

## 常见改动入口
- 新增面板按钮或流程：从 `App.tsx` 开始。
- 调整样式布局：编辑 `styles.css`。
