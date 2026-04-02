import { promises as fs } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const docsDir = path.join(root, 'docs');
const outputJsonPath = path.join(docsDir, 'project-map.json');
const outputMarkdownPath = path.join(docsDir, 'PROJECT_INDEX.md');

const IGNORE_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'tmp',
  'output'
]);

const TOP_LEVEL_SCOPE = [
  'src',
  'server',
  'scripts',
  'public'
];

const moduleCatalog = [
  {
    id: 'panel-ui',
    path: 'src/panel',
    owner: 'frontend-extension',
    purpose: '侧边栏 UI，承载扫描、自动填写、主观题生成与卡密交互。',
    public_api: ['App', 'main.tsx'],
    depends_on: ['src/shared/message.ts', 'src/types.ts', 'src/background/main.ts', 'src/content/main.ts'],
    entry_points: ['src/panel/main.tsx']
  },
  {
    id: 'background-service-worker',
    path: 'src/background',
    owner: 'extension-core',
    purpose: '处理面板消息、调用豆包接口、执行卡密激活和状态校验。',
    public_api: ['chrome.runtime.onMessage', 'generate_subjective_answer', 'activate_license'],
    depends_on: ['src/shared/storage.ts', 'src/types.ts', 'server/app.mjs (运行时部署后经 HTTP 调用)'],
    entry_points: ['src/background/main.ts']
  },
  {
    id: 'content-runtime',
    path: 'src/content',
    owner: 'extension-runtime',
    purpose: '在问卷页面扫描题目、执行规则点击、回填主观题答案。',
    public_api: ['scan_page', 'execute_choice_rules', 'apply_subjective_answer'],
    depends_on: ['src/types.ts'],
    entry_points: ['src/content/main.ts']
  },
  {
    id: 'shared-kernel',
    path: 'src/shared',
    owner: 'extension-core',
    purpose: '封装跨层通信和本地存储。',
    public_api: ['sendToActiveTab', 'sendToBackground', 'getSettings/saveSettings', 'getLicenseState/saveLicenseState'],
    depends_on: ['chrome.runtime', 'chrome.tabs', 'chrome.storage.local'],
    entry_points: ['src/shared/message.ts', 'src/shared/storage.ts']
  },
  {
    id: 'license-server',
    path: 'server',
    owner: 'backend-license',
    purpose: '提供卡密激活接口并维护本地 JSON 存储。',
    public_api: ['GET /health', 'POST /api/licenses/activate'],
    depends_on: ['server/lib/store.mjs'],
    entry_points: ['server/app.mjs']
  },
  {
    id: 'build-assets',
    path: 'scripts',
    owner: 'build-tooling',
    purpose: '构建后补齐扩展资源文件与项目文档索引。',
    public_api: ['copy-extension-assets.mjs', 'update-project-index.mjs'],
    depends_on: ['public/manifest.json'],
    entry_points: ['scripts/copy-extension-assets.mjs', 'scripts/update-project-index.mjs']
  }
];

async function main() {
  await fs.mkdir(docsDir, { recursive: true });

  const tree = await buildTree(root, 0, 3);
  const map = buildProjectMap(tree);

  await fs.writeFile(outputJsonPath, JSON.stringify(map, null, 2) + '\n', 'utf8');
  await fs.writeFile(outputMarkdownPath, buildProjectIndexMarkdown(tree), 'utf8');

  console.log(`Updated: ${path.relative(root, outputJsonPath)}`);
  console.log(`Updated: ${path.relative(root, outputMarkdownPath)}`);
}

async function buildTree(dir, depth, maxDepth) {
  if (depth > maxDepth) {
    return [];
  }

  const entries = await fs.readdir(dir, { withFileTypes: true });
  const sorted = entries
    .filter((entry) => {
      if (entry.name.startsWith('.')) return false;
      if (IGNORE_DIRS.has(entry.name)) return false;
      if (depth === 0 && !TOP_LEVEL_SCOPE.includes(entry.name) && !isRootFile(entry.name)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));

  const result = [];
  for (const entry of sorted) {
    const abs = path.join(dir, entry.name);
    const rel = path.relative(root, abs).replaceAll(path.sep, '/');
    if (entry.isDirectory()) {
      const children = await buildTree(abs, depth + 1, maxDepth);
      result.push({
        type: 'directory',
        name: entry.name,
        path: rel,
        children
      });
    } else {
      result.push({
        type: 'file',
        name: entry.name,
        path: rel
      });
    }
  }
  return result;
}

function isRootFile(name) {
  return new Set([
    'README.md',
    'package.json',
    'vite.config.ts',
    'tsconfig.json',
    'tsconfig.app.json',
    'panel.html',
    '需求文档.md',
    '卡密后端接口约定.md',
    '服务器部署说明.md'
  ]).has(name);
}

function buildProjectMap(tree) {
  return {
    generatedAt: new Date().toISOString(),
    project: {
      name: '问卷 AI 辅助工具',
      type: 'Chrome Extension (MV3) + Node.js License Server'
    },
    structure: flattenTree(tree),
    modules: moduleCatalog,
    startup: {
      extension: ['npm install', 'npm run build', '在 Chromium 加载 dist/ 扩展目录'],
      backend: ['npm run server:init', 'npm run server:start']
    }
  };
}

function flattenTree(tree) {
  const rows = [];
  function walk(nodes) {
    for (const node of nodes) {
      rows.push({ path: node.path, type: node.type });
      if (node.type === 'directory') {
        walk(node.children);
      }
    }
  }
  walk(tree);
  return rows;
}

function buildProjectIndexMarkdown(tree) {
  const lines = [];
  lines.push('# PROJECT_INDEX');
  lines.push('');
  lines.push('## 项目定位');
  lines.push('- 名称：问卷 AI 辅助工具');
  lines.push('- 类型：Chrome 扩展（MV3）+ 最小卡密后端（Node.js + Express）');
  lines.push('- 目标：按规则自动处理问卷选择题，并用豆包辅助主观题作答。');
  lines.push('');
  lines.push('## 目录结构（最多 3 层）');
  lines.push('```text');
  renderTreeLines(tree, '', lines);
  lines.push('```');
  lines.push('');
  lines.push('## 核心模块');
  for (const module of moduleCatalog) {
    lines.push(`### ${module.id}`);
    lines.push(`- 路径：\`${module.path}\``);
    lines.push(`- 职责：${module.purpose}`);
    lines.push(`- 入口：${module.entry_points.map((item) => `\`${item}\``).join('、')}`);
    lines.push(`- 关键依赖：${module.depends_on.map((item) => `\`${item}\``).join('、')}`);
  }
  lines.push('');
  lines.push('## 启动与调试（最小步骤）');
  lines.push('1. `npm install`');
  lines.push('2. `npm run build`');
  lines.push('3. `npm run server:init`');
  lines.push('4. `npm run server:start`');
  lines.push('5. Chromium 扩展页开启开发者模式，加载 `dist/`。');
  lines.push('');
  lines.push('## 新线程最小阅读顺序');
  lines.push('1. 本文件（`docs/PROJECT_INDEX.md`）');
  lines.push('2. `docs/CHANGELOG_CONTEXT.md`');
  lines.push('3. 目标模块目录下的 README（例如 `src/panel/README.md`）');
  lines.push('4. 仅按需打开具体实现文件。');
  lines.push('');
  lines.push('## 维护规则');
  lines.push('- 功能完成后执行：`node scripts/update-project-index.mjs`');
  lines.push('- 若模块职责发生变化，同时更新本文件与 `docs/project-map.json`。');
  lines.push('- 每次合并功能后补充 `docs/CHANGELOG_CONTEXT.md`。');
  lines.push('');
  return lines.join('\n') + '\n';
}

function renderTreeLines(nodes, indent, lines) {
  nodes.forEach((node, index) => {
    const isLast = index === nodes.length - 1;
    const connector = isLast ? '└─ ' : '├─ ';
    lines.push(`${indent}${connector}${node.name}`);
    if (node.type === 'directory' && node.children.length > 0) {
      const nextIndent = `${indent}${isLast ? '   ' : '│  '}`;
      renderTreeLines(node.children, nextIndent, lines);
    }
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
