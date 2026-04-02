# src/background

## 职责
扩展后台 service worker。处理面板消息、读写设置、校验卡密、调用豆包接口生成主观题建议。

## 关键文件
- `main.ts`：后台消息分发、卡密激活逻辑、豆包请求与响应处理。

## 对外依赖
- `src/shared/storage.ts`：本地存储读写。
- `src/types.ts`：消息与数据类型。
- `VITE_LICENSE_ACTIVATE_ENDPOINT`：可配置卡密激活后端地址。

## 常见改动入口
- 增加新的后台消息类型：在 `main.ts` 的 `handleMessage` 中扩展。
- 调整 AI 生成参数或提示词：在 `generateSubjectiveAnswer` 相关逻辑修改。
