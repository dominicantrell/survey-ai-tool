# server

## 职责
最小卡密后端服务。用于卡密激活校验与设备绑定限制。

## 关键文件
- `app.mjs`：Express 服务与 `/api/licenses/activate`、`/health` 接口。
- `lib/store.mjs`：卡密 JSON 文件读写、增删改查工具。
- `scripts/*.mjs`：初始化、创建卡密、查询、解绑命令脚本。

## 数据文件
- `server/data/licenses.json`：卡密数据存储（运行后自动生成）。

## 常见改动入口
- 接口行为调整：优先改 `app.mjs`。
- 卡密字段结构调整：改 `lib/store.mjs`，并同步脚本。
