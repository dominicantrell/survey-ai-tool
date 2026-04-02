# src/shared

## 职责
放置跨层共享能力：消息发送封装与本地存储封装。

## 关键文件
- `message.ts`：面板到 content/background 的消息封装与错误处理。
- `storage.ts`：`chrome.storage.local` 的 settings/license 读写。

## 常见改动入口
- 新增消息通信封装：改 `message.ts`。
- 新增持久化字段：改 `storage.ts` 与 `src/types.ts`。
