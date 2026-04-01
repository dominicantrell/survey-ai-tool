# 问卷 AI 辅助工具

一个基于浏览器插件的问卷辅助 MVP：

- 选择题按全局规则直接批量拟人化填写
- 主观题接入豆包生成建议并手动回填

## 开发

```bash
npm install
npm run build
```

构建完成后，产物在 `dist/` 目录。

## 最小后端

项目内已经附带了一个最小可用的卡密后端，目录在 [server](/Users/tammy/Desktop/问卷AI辅助工具/server)。

可用脚本：

```bash
npm run server:init
npm run license:create
npm run license:list
npm run server:start
```

说明：

- `server:init`：初始化卡密数据文件
- `license:create`：生成卡密，默认不限设备
- `license:list`：查看当前全部卡密
- `server:start`：启动卡密校验服务

## 本地加载

1. 打开 Chrome 或其他 Chromium 浏览器
2. 进入扩展程序页面并开启“开发者模式”
3. 选择“加载已解压的扩展程序”
4. 选择当前项目下的 `dist/` 目录
5. 点击扩展图标即可打开侧边栏

## 已实现能力

- 识别当前页的单选题、多选题、量表题、主观题
- 按规则直接执行当前页选择题自动填写
- 支持位置偏好、语义偏好、多选数量、节奏速度、极端规避
- 执行结果会在面板中展示
- 支持豆包生成主观题回答并回填到页面
- 支持卡密激活，未激活时禁止使用自动填写与 AI 辅助功能

## 豆包配置

在插件侧边栏底部填写：

- `API Key`
- `模型名称`

默认模型为 `doubao-1-5-lite-32k-250115`。

## 卡密机制

- 插件侧边栏新增了“卡密激活”区域
- 用户输入卡密后，扩展会向后台校验接口发起请求
- 校验通过后，会在本地保存激活状态、掩码卡密、设备标识、激活时间和到期时间
- 未激活或已过期时，选择题自动填写和主观题 AI 辅助都会被锁定

当前需要你自行对接的后端地址在 [src/background/main.ts](/Users/tammy/Desktop/问卷AI辅助工具/src/background/main.ts) 里的 `LICENSE_ACTIVATE_ENDPOINT`：

- 构建时优先读取环境变量 `VITE_LICENSE_ACTIVATE_ENDPOINT`
- 未配置时默认使用 `http://127.0.0.1:8787/api/licenses/activate`
- 建议后端至少返回 `valid` 或 `activated` 字段，以及可选的 `expiresAt`、`message`
- 当前请求体会带上 `licenseKey`、`machineId`、`extensionId`、`extensionVersion`
- 更完整的对接说明见 [卡密后端接口约定.md](/Users/tammy/Desktop/问卷AI辅助工具/卡密后端接口约定.md)

## 当前限制

- 题型识别依赖通用 DOM 规则，不保证适配所有问卷站点
- 不支持自动翻页和自动提交
- 不支持复杂矩阵题、排序题、联动题
- 选择题执行前没有预览步骤，会直接按当前规则写入页面
