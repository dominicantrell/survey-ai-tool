# PROJECT_INDEX

## 项目定位
- 名称：问卷 AI 辅助工具
- 类型：Chrome 扩展（MV3）+ 最小卡密后端（Node.js + Express）
- 目标：按规则自动处理问卷选择题，并用豆包辅助主观题作答。

## 目录结构（最多 3 层）
```text
├─ 服务器部署说明.md
├─ 卡密后端接口约定.md
├─ 需求文档.md
├─ package.json
├─ panel.html
├─ public
│  └─ manifest.json
├─ README.md
├─ scripts
│  ├─ copy-extension-assets.mjs
│  └─ update-project-index.mjs
├─ server
│  ├─ app.mjs
│  ├─ data
│  ├─ lib
│  │  └─ store.mjs
│  ├─ README.md
│  └─ scripts
│     ├─ create-license.mjs
│     ├─ init-store.mjs
│     ├─ list-licenses.mjs
│     ├─ list-used-licenses.mjs
│     └─ unbind-license.mjs
├─ src
│  ├─ background
│  │  ├─ main.ts
│  │  └─ README.md
│  ├─ content
│  │  ├─ main.ts
│  │  └─ README.md
│  ├─ panel
│  │  ├─ App.tsx
│  │  ├─ main.tsx
│  │  ├─ README.md
│  │  └─ styles.css
│  ├─ shared
│  │  ├─ message.ts
│  │  ├─ README.md
│  │  └─ storage.ts
│  ├─ types.ts
│  └─ vite-env.d.ts
├─ tsconfig.app.json
├─ tsconfig.json
└─ vite.config.ts
```

## 核心模块
### panel-ui
- 路径：`src/panel`
- 职责：侧边栏 UI，承载扫描、自动填写、主观题生成与卡密交互。
- 入口：`src/panel/main.tsx`
- 关键依赖：`src/shared/message.ts`、`src/types.ts`、`src/background/main.ts`、`src/content/main.ts`
### background-service-worker
- 路径：`src/background`
- 职责：处理面板消息、调用豆包接口、执行卡密激活和状态校验。
- 入口：`src/background/main.ts`
- 关键依赖：`src/shared/storage.ts`、`src/types.ts`、`server/app.mjs (运行时部署后经 HTTP 调用)`
### content-runtime
- 路径：`src/content`
- 职责：在问卷页面扫描题目、执行规则点击、回填主观题答案。
- 入口：`src/content/main.ts`
- 关键依赖：`src/types.ts`
### shared-kernel
- 路径：`src/shared`
- 职责：封装跨层通信和本地存储。
- 入口：`src/shared/message.ts`、`src/shared/storage.ts`
- 关键依赖：`chrome.runtime`、`chrome.tabs`、`chrome.storage.local`
### license-server
- 路径：`server`
- 职责：提供卡密激活接口并维护本地 JSON 存储。
- 入口：`server/app.mjs`
- 关键依赖：`server/lib/store.mjs`
### build-assets
- 路径：`scripts`
- 职责：构建后补齐扩展资源文件与项目文档索引。
- 入口：`scripts/copy-extension-assets.mjs`、`scripts/update-project-index.mjs`
- 关键依赖：`public/manifest.json`

## 启动与调试（最小步骤）
1. `npm install`
2. `npm run build`
3. `npm run server:init`
4. `npm run server:start`
5. Chromium 扩展页开启开发者模式，加载 `dist/`。

## 新线程最小阅读顺序
1. 本文件（`docs/PROJECT_INDEX.md`）
2. `docs/CHANGELOG_CONTEXT.md`
3. 目标模块目录下的 README（例如 `src/panel/README.md`）
4. 仅按需打开具体实现文件。

## 维护规则
- 功能完成后执行：`node scripts/update-project-index.mjs`
- 若模块职责发生变化，同时更新本文件与 `docs/project-map.json`。
- 每次合并功能后补充 `docs/CHANGELOG_CONTEXT.md`。

