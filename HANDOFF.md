# SVG Studio — 项目交接与上下文整理

> 用途：本窗口上下文过长，开新对话时用本文档快速恢复项目全貌。  
> 最近一次整理：2026-12-30（已接入 Pattern Studio AI 助手）  
> GitHub 仓库：<https://github.com/miyagi333/web_SVG>（`main` 分支；换云电脑时先 clone 下来再继续）  
> 项目目录：`/workspace/svg-studio`  
> 交流语言：默认简体中文；工作风格：先检查架构再实现、不重写整个项目、保留旧功能与测试、如实汇报验证结果。

---

## 0. 给新对话的开场提示词（可直接复制）

```text
继续开发 SVG Studio。代码仓库：https://github.com/miyagi333/web_SVG（公开仓库，main 分支）。如果当前环境还没有代码，先 clone 到 /workspace/svg-studio：git clone https://github.com/miyagi333/web_SVG.git /workspace/svg-studio，然后在项目目录运行 pnpm install；如果代码已在本地，直接读它。接着读 /workspace/svg-studio/HANDOFF.md 了解项目全貌、已完成任务、代码结构和发布流程。

当前基线：Task 7（Pattern Studio AI 助手，DeepSeek，经 Cloudflare Worker 同源 `/api/assistant`）已完成并通过 pnpm check（348 项测试）/ build / 本地 wrangler dev 真实模型 / Chromium QA；Task 6 的编辑器 UI 精修 + Pattern Studio 与 Task 5 的视觉系统保持不变。

约束：
- 只用 pnpm（不要用 npm install）；Next.js 静态导出（output: "export", trailingSlash: true, typedRoutes）；全部生成保持纯客户端/构建时，不接外部 API 或付费服务。
- 保留已有功能与全部 348 项测试；改代码前先检查现有架构；优先视觉质量而不是增加控制项。
- 完成前如实运行并汇报 pnpm check、pnpm build 等验证结果。
- 我当前没有指定新任务时，请先确认要做的范围和是否需要我先看某部分代码。
```

（如果新对话有具体新任务，把最后一条替换为任务描述即可。）

---

## 1. 项目一句话

**SVG Studio** 是一个免费在线 SVG 创意生成器：基于 Next.js App Router 的静态站点，包含营销首页、生成器索引、四个实时 SVG 编辑器（Blob / Wave / Gradient / Pattern Studio），支持确定性种子、6 种艺术指导风格、24 套策展预设、Pattern Studio 的 8 大图案家族 / 24 套图案预设 / 无缝 tile / AI 助手（DeepSeek，对话调参与 Generate 模式）、实时预览与独立 SVG / PNG 下载。

- GitHub 仓库：<https://github.com/miyagi333/web_SVG>（main；2026-12-26 从旧云电脑迁移，已替换原 tcg-game 残留内容）
- 在线地址：<https://a312ec934a6473a83.app.workbuddy.host/?sharecode=FZA5YIEIYZ>
- Showcase：<https://a312ec934a6473a83.app.workbuddy.host/showcase/?sharecode=FZA5YIEIYZ>
- 离线包：`/workspace/svg-studio-static.zip`（约 1.5 MB，解压后打开 `index.html`，资源为相对路径）
- 在线部署产物：`/workspace/svg-studio/out`
- Cloudflare Workers 部署：`wrangler.jsonc`（`name: web-svg`，`main: worker/index.ts`，`assets.directory: ./out`，`assets.binding: ASSETS`，`run_worker_first: ["/api/*"]`，`not_found_handling: 404-page`）；构建命令 `pnpm build`、部署命令 `npx wrangler deploy`；`wrangler` 已加入 devDependencies，`pnpm-workspace.yaml` 用 `allowBuilds` 允许 `esbuild`/`workerd` 安装脚本。**生产必须配置 Cloudflare Secret `DEEPSEEK_API_KEY`**；本地用被 git 忽略的 `.dev.vars`，`pnpm build && pnpm exec wrangler dev` 可同时跑静态页与 `/api/assistant`；`pnpm exec wrangler deploy --dry-run` 可干跑验证。
- `file://` 离线产物：`/workspace/svg-studio/offline`

---

## 2. 技术栈与固定约束

| 层          | 选择                                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------------------- |
| 框架        | Next.js 16.5.3（App Router，Turbopack，`output: "export"`，`trailingSlash: true`，`typedRoutes: true`） |
| 语言        | TypeScript 5.9.3，strict + 额外严格检查（含 `noUncheckedIndexedAccess`）                                |
| UI          | React 19.3.1 + Tailwind CSS v4（CSS-first tokens）+ shadcn/ui 风格组件（Radix 基元）                    |
| 状态        | Zustand 5.1.1                                                                                           |
| 校验        | Zod 4.6.7                                                                                               |
| 图标 / 字体 | lucide-react / Geist（自托管）                                                                          |
| 测试        | Vitest 5.1.2 + Testing Library（jsdom）                                                                 |
| 工具链      | pnpm 12.16.1、ESLint 9.39.5（flat config）、Prettier 3                                                  |

必须遵守：

- **包管理器只用 pnpm**：环境里 npm 镜像有问题，不要用 `npm install`；`pnpm install` 可用。
- **生成逻辑纯客户端/构建时**：不接外部 API、AI 服务或付费服务；`src/engine/**` 不导入 React、Next.js 或浏览器 API，不访问时钟，不用 `Math.random`。
- **确定性**：相同生成器 + 配置（含 `seed` 与 `style`）必须产生字节完全一致的 SVG；元素 id 必须唯一且风格/种子隔离，支持同页多 SVG 共存。
- **合法独立 SVG**：输出以 `<svg ...>` 开头、`</svg>` 结尾，含 `xmlns`、`width`、`height`、`viewBox`、`role="img"`、`<title>`，无 `NaN/undefined/Infinity`，XML 标签良构，`url(#id)` 引用均可解析。
- **静态导出**：不能使用不兼容静态导出的动态 server route / Route Handler。需要静态的 metadata 路由（`sitemap.ts`、`robots.ts`、`opengraph-image.tsx`）已声明 `export const dynamic = "force-static"`。
- **`typedRoutes`**：配置里的路径字符串通过 `AppLink` 统一转成 `Route`；新增页面/路由后才能被类型识别（`pnpm typecheck` 先跑 `next typegen`）。
- 提交前必须过：`pnpm check`（typecheck + eslint + prettier check + vitest）与 `pnpm build`。
- 保持既有功能、既有测试（旧引擎测试默认走 `style: "minimal"` 的旧结构，不能随意改引擎默认风格）。

---

## 3. 已完成任务历史

### Task 1 — 项目基础搭建（早期）

- 建立 Next.js App Router + TS + Tailwind v4 + shadcn/ui 风格基础、Zustand、Zod、严格 TS。
- 全局样式 tokens、字体、可复用布局（Container / Section / PageHeader）、响应式导航与页脚、metadata / OG 默认、占位路由、ESLint / Prettier、README。
- 当时要求：白/中性底、深色字、紫蓝珊瑚强调、圆角卡片、细边框阴影；暂不实现生成器。

### Task 2 — 首页与基础导出/离线包（早期）

- 完成落地页（Hero、原创 SVG 主视觉、生成器卡片、How it works、社区占位、Footer），完全响应式、可访问。
- 配置静态导出与离线脚本（`export:offline` 生成 `offline/` 相对路径版本）。

### Task 3 — 模块化 SVG 生成引擎

- 四个独立生成器：Blob / Wave / Gradient / Pattern，纯 TS，Zod 校验，种子随机（Murmur3 + mulberry32），配置与 React 分离。
- 单元测试覆盖合法 SVG、确定性、配置校验、边界情况。

### Task 4 — 编辑器接入 UI

- 四个生成器挂到 `/generators/[slug]`，实时预览、源码输出、Randomize / Reset / Copy / Download、画布与专用控制项、Zustand store 持久于会话内。
- 集成测试覆盖编辑器交互。

### Task 5 — 视觉质量升级（刚完成）

- 引入 Style Preset 系统：`minimal`、`vibrant`、`futuristic`、`organic`、`retro`、`luxury`。
- 四个生成器按风格艺术指导渲染（多层、渐变、光晕/发光滤镜、颗粒纹理、网格、轨道、太阳、金线、星芒等）。
- 4 × 6 = **24 套策展预设**（`STYLE_PRESETS`），默认编辑器（`vibrant`）打开即有视觉完成度。
- 编辑器新增风格选择器；Randomize 保留当前风格；Reset 恢复当前风格预设；Blob 增加 Grain texture 开关。
- 新增 `/showcase` 静态视觉展示页：4 生成器 × 6 风格 × 3 seeds = 72 张示例 SVG；已加入导航、页脚与 sitemap。
- 测试从 184 项增加到 **241 项**（14 个测试文件），旧测试全部保留通过。
- 已执行 `pnpm check`、`pnpm build`、Chromium 桌面/移动端 QA，刷新离线 zip 并重新发布在线。

### Task 6 — 编辑器 UI 精修 + Pattern Studio 集成（刚完成，用户任务名亦为 Task 5）

- 目标：增量增强，不重写、不新增第二套编辑器、不重建首页；保留原视觉识别（字体、圆角、间距、紫色强调、现有导航/预设/状态/导出）。
- **编辑器 UI**：
  - Live Preview 成为默认且唯一主视图；SVG 源码移入次级 **Code** tab（面板保留在 DOM 并用 `hidden` 切换，导出/测试继续可用）；Copy SVG / Download SVG / 新增 Download PNG 常驻 tab 行右侧。
  - 控制面板顺序统一为 Style → Colours → Background → Canvas size → 生成器主参数 → Advanced settings（可折叠 `<details open>`）→ Seed；颜色区上移、色块放大、增删按钮更易点、间距压缩。
  - 桌面（≥1024px）预览与控件并排，右侧控件 sticky + 独立滚动；移动端纵向堆叠且预览在前；所有视口无横向溢出。
  - Blob/Wave/Gradient 控件拆成主参数与高级参数（Grain texture、Frequency、径向 Centre X/Y/Radius 等归入 Advanced）。
- **Pattern Studio**（复用 `pattern` 生成器 / 路由 `/generators/pattern`，不新增 GeneratorId）：
  - 引擎新增 `family`（8 家族：geometric / minimal / organic / op-art / bauhaus / islamic / retro / memphis）、`preset`、`scale`、`complexity`、`tile` 字段，旧字段与默认值保留；`family: "geometric"` 走原 6 风格渲染器（旧测试与旧风格预设字节兼容），新 7 家族各有独立渲染器；每家族绘制到 2×2 单元 `<pattern>` 实现天然无缝，`rotation` 用 `patternTransform`，`tile: true` 输出单个方形 tile。
  - 24 套策展图案预设（每家族 3 套，含名称/描述/seed/色板/完整配置）与 12 套 `PATTERN_PALETTES`；预设缩略图由引擎实时生成 240×160 SVG。
  - 编辑器：家族选择（4 列）、预设卡片（3 列缩略图）、几何家族的 Shape 选择、Scale/Density/Spacing 主参数，Rotation/Complexity/Seamless tile 入 Advanced；调色板选择器 `PalettePicker`；Randomize 保留家族与预设、Reset 回预设默认、seed 可复现。
  - 导出：`src/lib/editor/export.ts` 提供 `svgToBlob`、`downloadBlob`、`svgToPngBlob`（浏览器内 Blob → Image → canvas → PNG，无外部服务）。
  - 首页卡片与 `/generators` 文案更新为 Pattern Studio，首页缩略图改为实际引擎生成的 Memphis “Confetti Club” 图案；`/showcase` 继续使用 6 风格 × pattern。
- 测试从 241 增至 **321 项**（16 个文件）：新增 `pattern-studio.test.ts`（71，引擎）、`pattern-studio.test.tsx`（9，编辑器 jsdom）。
- 已执行 `pnpm format` + `pnpm check`（typecheck / eslint / prettier check / 321 tests）、`pnpm build`（31 页）、Chromium 1440/390 等视口的端到端 QA（含真实 SVG/PNG 下载、复制、其它三个生成器回归、首页链接跳转、`/generators`、`/showcase`）。

### Task 7 — Pattern Studio AI 助手（DeepSeek，2026-12-30）

- 用户决策：模型 DeepSeek、主要面向海外用户、只接入 Pattern Studio、同意模式 A（配置补丁而非自由 SVG）；聊天框下方增加 `Generate mode` 开关；暂不做匿名额度/IP 限制（用户明确表示测试也不想受限、注册功能尚未有）；AI 回复语言随用户输入，不强制中文。
- 架构：Next.js 仍 `output: "export"`；新增 Cloudflare Worker `worker/index.ts` 同源提供 `POST /api/assistant`，其余请求交 `env.ASSETS.fetch(request)`；`wrangler.jsonc` 增加 `main`、`assets.binding: "ASSETS"`、`run_worker_first: ["/api/*"]`。
- 服务端（`src/lib/assistant/server.ts` + `prompt.ts`）：调用 `https://api.deepseek.com/chat/completions`（默认 `deepseek-chat`，`DEEPSEEK_MODEL` / `DEEPSEEK_BASE_URL` 可覆盖），`response_format: { type: "json_object" }`，系统提示内嵌 8 家族 / 24 预设 / 12 调色板目录、参数范围与当前配置；回复 JSON 用引擎同款 Zod 校验，失败（非法 JSON、非法 patch、preset/family 不匹配、patch 无法套用）自动带纠错信息重试 1 次，仍失败返回 502。超时 25s，请求体上限 128KB，消息最多 20 条 / 单条 8000 字符。
- 两种模式（`src/lib/assistant/schema.ts`、`patch.ts`、`src/store/assistant-store.ts`）：
  - **Chat（默认）**：模型返回 `{ reply, patch }`；`patch` 只含变更字段。`applyAssistantPatch()` 支持 preset 基准（保当前画布尺寸）、仅改 family 时自动首个策展预设、`background: null` 移除背景、overrides，最终经 `patternConfigSchema` 校验。有效且产生变化时通过 editor store 新增的 `setPatternConfig()` 写入（预览与右侧控件实时同步），消息显示变更摘要与一步 Undo；`patch: null` 只回复文字不改配置。
  - **Generate mode（输入框下方开关）**：模型返回完整 `{ config }`；面板只显示格式化 JSON 代码块 + Copy + Apply to generator（不自动应用），Apply 后可 Undo；关闭开关恢复 Chat 并保留会话历史。
- 前端：`src/components/editor/assistant-panel.tsx`（对话 log、示例提示词、输入框、Generate mode 开关、代码块、Copy/Apply/Undo、错误提示与 Retry）；`generator-editor.tsx` 仅 pattern 右侧卡片顶部增加 `Controls / AI assistant` pills tab（默认仍 Controls，旧测试保持通过）；复制 helper 抽到 `src/lib/editor/clipboard.ts` 并被两者复用。
- 本地密钥：`.dev.vars`（已加入 `.gitignore`，**不提交**）包含 `DEEPSEEK_API_KEY`；生产需在 Cloudflare Worker 设置**加密 Secret** `DEEPSEEK_API_KEY`（不要选明文“变量”：CI 每次 `wrangler deploy` 会清掉未写入 `wrangler.jsonc` `vars` 的明文变量；`wrangler.jsonc` 已加 `keep_vars: true` 兜底）。后台改完变量/Secret 后必须触发一次新部署（推代码或 Deployments → 重试部署）才生效；未生效时接口返回 503 "AI assistant is not configured yet."，静态站仍正常。
- 测试从 321 增至 **348 项**（19 个文件）：新增 `src/lib/assistant/__tests__/patch.test.ts`（9）、`server.test.ts`（11，mock fetch 验证请求形状、重试与错误映射）、`src/components/editor/__tests__/assistant-panel.test.tsx`（7，jsdom 验证双模式、撤销、复制/应用、切换模式、错误重试、仅 Pattern 可用）。
- 验证：`pnpm check`（348 tests）、`pnpm build`（31 页）、`pnpm exec wrangler deploy --dry-run`；本地 `wrangler dev` 以真实 DeepSeek key 测通 Chat 与 Generate（约 0.9s/次）；Chromium 1440/390/375/768/1024/1280/1920 QA（真实对话应用与撤销、控件同步、Generate 复制/应用/撤销、移动端真实对话、其它生成器回归、无 console 报错、无横向溢出）。

---

## 4. 目录结构速览

```text
/workspace/svg-studio
├── HANDOFF.md                  # 本文档
├── README.md                   # 项目说明（已更新至 Task 7）
├── next.config.ts              # export / trailingSlash / typedRoutes
├── wrangler.jsonc              # Cloudflare Worker + ASSETS（/api/* 走 Worker）
├── package.json                # scripts + 依赖
├── vitest.config.ts
├── worker/
│   └── index.ts                # POST /api/assistant + 其余交 env.ASSETS
├── scripts/
│   ├── make-offline.mjs        # out/ → offline/，把 /_next 绝对路径改为相对
│   └── serve-static.mjs        # pnpm start 用的静态服务器
├── out/                        # pnpm build 的在线部署产物
├── offline/                    # pnpm export:offline 的 file:// 产物
└── src/
    ├── app/                    # App Router 页面与元数据路由
    │   ├── page.tsx            # 首页
    │   ├── layout.tsx          # 字体、metadata 默认值、Header/Footer
    │   ├── generators/page.tsx # 生成器索引（显示 available 数量）
    │   ├── generators/[slug]/page.tsx # available → 挂载编辑器；planned → 占位
    │   ├── showcase/page.tsx   # 静态风格视觉展示页（Task 5）
    │   ├── sitemap.ts / robots.ts / opengraph-image.tsx / icon.svg
    │   └── 其他占位页面（templates、gallery、pricing、docs、blog、guides、faq、about、contact、brand、changelog、legal/*）
    ├── components/
    │   ├── ui/                 # button, card, badge, sheet, separator, navigation-menu
    │   ├── layout/             # Container, Section, SiteHeader, DesktopNav, MobileNav, SiteFooter, PageHeader
    │   ├── landing/            # 首页 sections + 原创 SVG 视觉
    │   ├── shared/             # AppLink, Logo, GeneratorCard, AccentSwatch, Placeholder…
    │   └── editor/
    │       ├── generator-editor.tsx   # 编辑器外壳：预览/源码/操作/Controls
    │       ├── style-picker.tsx       # 6 风格选择器（Task 5）
    │       ├── controls.tsx           # 共享控件（RangeControl、ColorListControl、SegmentedControl、Switch 等）
    │       ├── canvas-controls.tsx    # BackgroundControl / CanvasSizeControl / SeedControl（+ CanvasControls 组合导出）
    │       ├── blob-controls.tsx      # BlobControls + BlobAdvancedControls（Grain texture）
    │       ├── wave-controls.tsx      # WaveControls + WaveAdvancedControls（Frequency）
    │       ├── gradient-controls.tsx  # GradientColorsControls / GradientControls / GradientAdvancedControls
    │       ├── pattern-controls.tsx   # PatternControls（家族/预设/调色板外的参数）+ PatternAdvancedControls
    │       ├── assistant-panel.tsx    # AI 助手聊天/生成双模式面板（Task 7）
    │       └── __tests__/             # generator-editor.test.tsx（28）、pattern-studio.test.tsx（9）、assistant-panel.test.tsx（7）
    ├── config/                 # site.ts, navigation.ts, generators.ts（Zod 校验）
    ├── engine/                 # 纯 TS 生成引擎，详见第 5 节
    ├── lib/
    │   ├── assistant/          # schema / patch / prompt / server / client（Task 7）
    │   │   └── __tests__/      # patch.test.ts（9）、server.test.ts（11）
    │   ├── editor/clipboard.ts # 剪贴板复制 helper（Task 7 抽取）
    │   ├── editor/config.ts    # 编辑器默认值/随机化/风格预设应用/Pattern 预设应用与重置
    │   ├── editor/export.ts    # SVG/PNG Blob 生成与下载（Task 6）
    │   ├── showcase.ts         # Showcase 数据构建（Task 5）
    │   ├── metadata.ts         # createMetadata()
    │   └── utils.ts            # cn()
    ├── schemas/                # generator.ts / navigation.ts / site.ts
    └── store/
        ├── editor-store.ts     # 编辑器 Zustand store（Task 7 新增 setPatternConfig）
        ├── assistant-store.ts  # Pattern Studio AI 会话 store（Task 7）
        └── ui-store.ts         # UI 状态
```

---

## 5. 引擎层（`src/engine`）

### 5.1 公共契约

- `src/engine/types.ts`
  - `GENERATOR_IDS = ["blob", "wave", "gradient", "pattern"] as const`
  - `CanvasConfig`、`GenerationResult { id, svg, width, height, seed }`
  - `SvgGenerator<TConfig>`、`defineGenerator()`：`generate()` 先 `schema.parse()` 再 `render()`。
- `src/engine/index.ts`：统一导出公共 API 与类型。
  - 生成：`generateSvg(id, input)`、`generatorEngines`、`getGeneratorEngine(id)`
  - 风格：`STYLE_IDS`、`STYLES`、`STYLE_INFO`、`getStyleInfo`、`styleSchema`、`DEFAULT_ENGINE_STYLE`、`StyleId`、`StyleInfo`
  - 预设：`STYLE_PRESETS`、`getStylePreset`、`STYLE_PALETTE_POOLS`、`STYLE_BACKGROUNDS`、`PresetConfig`、`PresetConfigMap`
  - 颜色工具：`parseHexColor`、`rgbToHex`、`normalizeColor`、`mixColors`、`lightenColor`、`darkenColor`、`alphaOf`、`luminance`、`Rgb`/`Rgba`
- 校验：`src/engine/schemas.ts`（画布/颜色/seed 共享 schema）、各生成器自己的 `schema.ts`。
- 种子随机：`src/engine/random.ts`
  - `createRandom(seed)`（Murmur3 哈希 + mulberry32）→ `next/float/int/bool/pick/shuffle`。
  - 引擎内随机流按 `${id}:${seed}:${style}` 派生，保证风格与种子隔离。
  - 元素 id 通过 `seedSuffix` 从 `${seed}:${style}:${generator}` 派生（如 `blob-grain-...`）。
- 路径工具：`src/engine/spline.ts`（Catmull-Rom → cubic Bézier 闭合/开放路径）、`src/engine/svg.ts`（转义、数字格式化、SVG 文档壳）。
- 旧合法输出不变量见 `README.md` 与 `src/engine/__tests__/helpers.ts`（`findXmlProblems` / `expectValidSvg` / `pathPoints`）。

### 5.2 风格系统（Task 5 新增）

- `src/engine/styles.ts`
  - `STYLE_IDS = ["minimal","vibrant","futuristic","organic","retro","luxury"] as const`
  - `STYLE_INFO`：每个风格有 `id / name / tagline / description / swatches(3)`。
  - `DEFAULT_ENGINE_STYLE = "minimal"`：**引擎 schema 默认值**，用于兼容旧输出与旧测试。
  - `STYLES`、`getStyleInfo()`。
- `src/engine/color.ts`：解析 `#rgb/#rgba/#rrggbb/#rrggbbaa`，混合、提亮、压暗、透明度、亮度。
- `src/engine/style-kit.ts`：无随机数的 SVG 构建块，供生成器复用。
  - `linearGradientDef` / `radialGradientDef` / `stopsMarkup`
  - `backgroundRect`
  - `blurFilterDef`、`glowFilterDef`、`textureFilterDef`（`feTurbulence + feColorMatrix + feComponentTransfer + feComposite(operator="in", in2="SourceAlpha") + feMerge` 颗粒滤镜）
  - `clipPathDef`、`sparklePath`、`filterSeed`
- `src/engine/presets.ts`
  - `STYLE_PRESETS: { blob, wave, gradient, pattern } × { minimal, vibrant, futuristic, organic, retro, luxury }`，共 24 套，**不含 `seed`**（类型 `PresetConfigMap` / `PresetConfig`）。
  - `getStylePreset(id, style)`：返回独立深拷贝。
  - `STYLE_PALETTE_POOLS`：每风格 8 色调色板池，供编辑器 Randomize 与调色板使用。
  - `STYLE_BACKGROUNDS`：每风格默认背景色。
  - 配色方向：Minimal 暖白/墨灰；Vibrant 紫蓝珊瑚/浅紫底；Futuristic 深蓝黑 + 青紫霓虹；Organic 米色 + 绿/陶土；Retro 暖黄纸色 + 橙/青/墨；Luxury 近黑 + 金属金/香槟/祖母绿/酒红。

### 5.3 四个生成器与风格化

每个生成器目录为 `schema.ts + generator.ts + index.ts`；`schema` 都有 `style: styleSchema.default("minimal")`。

| 生成器       | 可配置项                                                                                                                                                                                            | 风格化要点（`style` 分派）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Blob**     | `complexity` 3–16、`contrast` 0–1、`scale` 0.2–1、`colors` 1–4、`texture` boolean（默认 false）、`style`                                                                                            | `layerPath()` 近均匀角度 + 2/3/5 谐波调制 + Catmull-Rom 闭合曲线生成有机轮廓；Minimal 单路径/多色才用线性渐变（保留旧结构）；Vibrant 光晕底、强调层、模糊投影、白描边、高光、虚线环、点、星芒；Futuristic 深底网格、轨道、发光滤镜、内轮廓、扫描线；Organic 水彩径向洗染、多层轮廓、叶脉线、种子点；Retro 斜纹/波点 pattern、条纹太阳（clipPath + pattern）、偏移阴影、粗墨线 `#27221f`、星芒；Luxury 金晕、金属渐变描边、衬底、投影、虚线环、金粉、星芒。可选颗粒纹理包裹整组。                                                                                                                                                                                                                                        |
| **Wave**     | `amplitude`、`frequency`、`layers` 1–6、`colors`、`style`                                                                                                                                           | `sampleLayers()` 用 `0.7*sin(a+pA) + 0.22*sin(2a+pB) + 0.08*sin(3a+pC)` 乘每层幅度系数；每层为 `WaveLayer`（curve / crest / closed / progress 等）。Minimal 每层扁平 path 无 defs；Vibrant 径向光球、模糊、每层纵向渐变 path + `<use>` 发光副本 + 顶部高光、圆点/空心圈/星芒；Futuristic 网格、地平线渐变、星空、行星 + 光环、虚线偏移、扫描线；Organic 洗染、模糊椭圆、半透明渐变、叶形装饰、花粉、颗粒；Retro 波点、条纹太阳、墨线 `#241f1c`、墨影、云线、高光、星芒；Luxury 金晕、金属渐变、双金线、金粉、星芒。                                                                                                                                                                                                     |
| **Gradient** | `type` linear/radial、`angle` 0–360°（0° = 左→右）、`stops` 2–8 且 offset 严格递增、`cx/cy/radius`（径向）、`style`                                                                                 | `linearEndpoints()` 保留旧几何行为；主渐变用 userSpaceOnUse 绝对坐标。Minimal 单主渐变定义 + 全屏 rect（保留 `gradient-fill-` id 前缀与旧结构）；Vibrant 基础 rect + 5 个模糊大色斑（轻量 mesh）+ 玻璃环/白点 + 颗粒；Futuristic 主渐变 + 5 层径向 mesh 光斑 + 暗角 + 网格 + 发光核心环/虚线轨道 + 星点 + 扫描线；Organic 径向洗染 + 流动曲线 + 柔化 + 颗粒；Retro 波点 + 条纹太阳 + 四条色带 + 星芒 + 颗粒；Luxury 金色高光 + 暗角 + 斜向光泽 + Art-deco 放射细线 + 双线内嵌金框 + 金粉 + 星芒。                                                                                                                                                                                                                       |
| **Pattern**  | `family`（8 家族，见 5.4）、`preset`、`scale` 0.5–2、`complexity` 1–10、`tile`、`shape`（circle/square/triangle/diamond/hexagon）、`spacing`、`density` 0.1–1、`rotation` 0–360°、`colors`、`style` | 2×2 单元 tile，无缝平铺。`family: "geometric"` 使用原 6 风格渲染（下列描述仅适用于 geometric；`scale` 乘到 spacing，`complexity` 以 `1 + (complexity-5)*0.025` 微调 density，默认复杂度 5 时字节不变）。Minimal 每格纯色随机 shape（保持旧结构：4 shapes/cell、无额外装饰、rotation=0 无 transform、密度半径公式）；Vibrant 白纱、对角细线、渐变 shape + 描边、旋转点缀 + 径向高光/颗粒；Futuristic 十字准线、HUD 虚线环、发光 shape、角标、外部网格/扫描线/暗角/HUD 括号/星点；Organic 白纱、藤蔓曲线、径向渐变 shape、种子点、水彩洗染 + 颗粒；Retro 斜纹带、墨色偏移阴影、粗墨线 shape、星芒、波点 + 颗粒；Luxury 对角金线、外圈细金线、金属渐变 shape、内层线框、旋转小菱形金点、暗角/金晕、双线金框、金粉 + 颗粒。 |

各生成器标题仍为 `SVG Studio ${Name} — seed ${seed}`；具体实现见各 `generator.ts`。

### 5.4 Pattern Studio（Task 6 新增，`src/engine/pattern/`）

- `schema.ts`：`PATTERN_FAMILIES = ["geometric","minimal","organic","op-art","bauhaus","islamic","retro","memphis"]`；`patternConfigSchema` 新增 `family`（默认 `"geometric"`）、`preset?`、`scale`（0.5–2，默认 1）、`complexity`（1–10 默认 5）、`tile`（默认 false）；原 `style/shape/spacing/density/rotation/colors` 全部保留。
- `families.ts`：`patternGeometry(config)` → `pitch = spacing * scale`、`tileSize = pitch * 2`；`renderFamilyLayers(config, random, suffix)` 分派 7 个新家族渲染器（不落 `random` 之外的不确定源）：
  - `minimal`：同心细线圆环 + 中心点 + 角点小菱形；
  - `organic`：radialGradient 渐变 pebble（Catmull-Rom 闭合）+ 相位连续的正弦藤蔓 + 种子点；
  - `op-art`：每格以交替对角为圆心画渐变半径的 1/4 圆盘同心扇形（欧普干涉）；
  - `bauhaus`：每格 6 种模件随机之一（1/4 圆+矩形、双三角+环、太阳+色块、圆+拱、竖杠+方块、层层 1/4 圆）；
  - `islamic`：girih 骨架线、角点菱形、八边形 + 叠方八角星 + 半透明内芯；
  - `retro`：彩虹扇贝 1/4 圆弧 + 雏菊；
  - `memphis`：每格 1–4 个旋转模件（squiggle / zigzag / ring+dot / triangle / plus / confetti trio），位置夹紧到安全边距。
  - 公共工具：`patternOpen`（rotation≠0 时 `patternTransform="rotate(deg cx cy)"`）、`tileMarkup`、`tileRectMarkup`、`expandPalette`、`darkestOf`、`polygonPoints`、`quarterWedge`、`quarterArc`。元素 id 前缀 `pattern-${family}-tile-${suffix}`（geometric 仍为 `pattern-tile-${suffix}`）。
- `presets.ts`：`PATTERN_FAMILY_INFO`（名称/描述/色板/swatches）、`PATTERN_FAMILY_LIST`、`PATTERN_PALETTES`（12 套）、`PATTERN_PRESETS`（24 套，每家族 3 套）、`getPatternPreset(id)`、`getPatternPresetsByFamily(family)`、`patternPresetToConfig(preset, overrides?)`（返回独立配置，`preset` 设为预设 id，`seed` 可覆盖）。
- `generator.ts`：`renderPattern` 计算 `suffix = seedSuffix(`${seed}:${style}:${family}:${width}x${height}:pattern`)` 与 `createRandom(`pattern:${seed}:${style}:${family}`)`；`family === "geometric"` 走旧渲染（paintsBackground 逻辑不变）；其余调 `renderFamilyLayers`；`tile: true` 时输出 `size × size` 单 tile SVG（含背景 rect，如启用），否则正常整幅画布。`patternGenerator.name = "Pattern Studio"`。
- 旧 `pattern.test.ts` / `styles.test.ts` / `presets.ts`（为 6 个旧 pattern 风格预设补 `family: "geometric"`、`scale: 1`、`complexity: 5`、`tile: false`）全部保持通过。

---

## 6. 编辑器层

### 6.1 数据层 `src/lib/editor/config.ts`

- `DEFAULT_STYLE: StyleId = "vibrant"`（编辑器默认风格；与引擎默认 `minimal` 不同）。
- `DEFAULT_SEED = "svg-studio"`。
- `CANVAS_MIN = 16`、`CANVAS_MAX = 4096`、`CANVAS_PRESETS`（landscape 1200×800、square 1200×1200、portrait 800×1200、social 1200×630、story 1080×1920）。
- `EDITOR_PALETTE`：原 Studio 强调色 + 全部 `STYLE_PALETTE_POOLS` 去重；前两个元素用字面量元组固定（因 `noUncheckedIndexedAccess`，`EDITOR_PALETTE[0]` 类型需为 `string`；不要改回普通 `string[]` + 强转元组，之前会触发 TS2352）。
- `DEFAULT_CONFIGS`：四个生成器各自 `{ ...getStylePreset(id, "vibrant"), seed: "svg-studio" }`。
- 关键函数：
  - `createDefaultConfig(id, style = DEFAULT_STYLE)`：返回该风格的独立默认配置。
  - `applyStylePreset(id, style, current)`：套用目标风格 preset，**保留当前 `width`/`height`/`seed`**，经 Zod `safeParse` 校验；失败返回 `null`。
  - `parseGeneratorConfig(id, input)`：Zod 校验入口。
  - `createSeed(length = 6)`：crypto 随机（降级 Math.random）。
  - `pickUnusedColor(colors)`、`randomizeConfig(id, current, seed?)`：
    - 保留 `current.style`、宽高、background（Pattern 还保留 `family` 与 `preset`）；
    - 颜色从 `STYLE_PALETTE_POOLS[current.style]` 抽取；
    - 参数范围：blob complexity 4–10 / contrast 0.3–0.86 / scale 0.58–0.94；wave layers 2–5 / frequency 1–4.5 / amplitude 随高度；gradient 随机 type/angle/stops；pattern spacing 9–19×4 / density 0.35–0.85 / rotation 15° 步进 / scale 0.9–1.2 / complexity 3–8（Task 6）；
    - 同 `seed` 结果确定。
  - `applyPatternPreset(current, presetId)`（Task 6）：查找 `getPatternPreset`，套用 `patternPresetToConfig(preset, { width, height })`（含 seed、family、preset id）保持当前画布尺寸，校验失败/未知 id 返回 `null`。
  - `resetPatternConfig(current)`（Task 6）：当前有 `preset` 时回到该预设默认（含画布）；否则 `createDefaultConfig("pattern", current.style)`。

### 6.2 Store `src/store/editor-store.ts`

`useEditorStore` 字段：

- `configs: { blob, wave, gradient, pattern }`（各自独立 slice）
- `updateConfig(id, patch)`：合并 patch 后经 Zod 校验；失败返回原 state。
- `setStyle(id, style)`：调用 `applyStylePreset(id, style, current)`，保留画布与 seed（注意：对 Pattern 会套用该风格的旧 pattern 预设，即 `family: "geometric"`，并清空图案预设 id）。
- `applyPatternPreset(presetId)`（Task 6）：调 `applyPatternPreset(configs.pattern, presetId)`，未知 id 时返回原 state。
- `randomize(id)`：`randomizeConfig(id, current)`（保留当前风格；Pattern 额外保留 family 与 preset id）。
- `reset(id)`：`id === "pattern"` 时调 `resetPatternConfig`（有预设回预设默认），其余 `createDefaultConfig(id, current.style)`。
- `resetAll()`：回到初始 vibrant 默认配置。
- 每个 slice 所有修改都经各自生成器 schema，非法输入不会进 store。

### 6.3 编辑器 UI

- `src/components/editor/generator-editor.tsx`（client component，仍是唯一编辑器外壳）
  - 通过 `useEditorStore` 读取当前 config；`useMemo` 调用 `generateSvg(id, config)` 实时生成。
  - 布局：`grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_356px] xl:grid-cols-[minmax(0,1fr)_384px]`；左侧一张预览卡（预览高度 `h-[320px] sm:h-[440px] lg:h-[540px] xl:h-[600px]`），右侧控制卡 `lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto`。
  - 视图：`view: "preview" | "code"`，默认 `preview`；tablist `aria-label="Editor view"` 两个 tab（`Preview` / `Code`）与对应 tabpanel（`hidden` 切换，不卸载）；`data-testid="generator-preview"`、`data-testid="svg-output"`、`data-testid="generator-preview"` 保持不变。
  - 顶部操作：Randomize（`Dices`）、Reset（`RotateCcw`）在预览卡头部；tab 行右侧：Copy SVG、Download SVG、Download PNG（导出中显示 "Exporting PNG…"，失败显示 `role="alert"` 文案并保留 SVG 下载）。
  - 预览下方 badges：风格名、Pattern 的家族名（`{Family} family`）、`Preset · {preset name}`（有 preset 时）、实际输出 `width × height`、seed；右侧提示 `Updates as you edit` 或 tile 模式的 `Seamless tile output`。
  - Controls 顺序（`<Separator />` 分隔）：`StylePicker` → Colours（`ColorListControl`；pattern 追加 Palettes `PalettePicker`）或 `GradientColorsControls` → `BackgroundControl` → `CanvasSizeControl` → 主参数（`BlobControls` / `WaveControls` / `GradientControls` / `PatternControls`）→ `AdvancedSection`（`BlobAdvancedControls` / `WaveAdvancedControls` / `GradientAdvancedControls` / `PatternAdvancedControls`）→ `SeedControl`。
  - 文件名 `${id}-${fileSeed}.svg` / `.png`；复制 helper 在 `src/lib/editor/clipboard.ts`（`navigator.clipboard` + `execCommand` fallback）。
  - Task 7：仅 `id === "pattern"` 时右侧卡片顶部显示 `role="tablist" aria-label="Pattern Studio panel"`，含 `Controls` / `AI assistant` 两个 tab；默认 `Controls`（状态按 generator id 保存在 `panelByGenerator`，无 effect setState），切到 `AI assistant` 挂载 `AssistantPanel`（卸载后会话保存在 assistant store）。
- `src/components/editor/style-picker.tsx`（Task 5）：`ControlSection title="Style"`，`role="group" aria-label="Style"` 3 列 6 按钮，`aria-pressed`；点击 `setStyle(generatorId, style)`。
- `src/components/editor/controls.tsx`（Task 6 扩展）：`ControlSection`、`RangeControl`、`NumberField`、`SegmentedControl`、`Switch`、`ColorField`、`ColorListControl`（色块 `size-8 rounded-[10px]`、移除按钮 `size-7`）、`ShapePicker`、`PalettePicker`（3 列色条，`role="group" aria-label="Colour palettes"`，按钮 `aria-label={name}` + `aria-pressed`）、`AdvancedSection`（`<details open>` + summary）。
- `canvas-controls.tsx`：`BackgroundControl`（switch "Background" + ColorField "Background colour"）、`CanvasSizeControl`（presets + Width/Height）、`SeedControl`；保留 `CanvasControls` 组合导出。
- `blob-controls.tsx`：`BlobControls`（Complexity/Contrast/Scale）+ `BlobAdvancedControls`（Grain texture，`aria-labelledby="blob-texture-label"`）。
- `wave-controls.tsx`：`WaveControls`（Layers/Amplitude）+ `WaveAdvancedControls`（Frequency）。
- `gradient-controls.tsx`：`GradientColorsControls`（stops 增删改）+ `GradientControls`（type + linear Angle）+ `GradientAdvancedControls`（radial 时 Centre X/Y/Radius）。
- `pattern-controls.tsx`（Task 6 重写）：`PatternControls` = 家族（4 列，`aria-label="Pattern family"`）→ 预设（3 列缩略图，`aria-label="Pattern presets"`，每按钮 `aria-label={preset.name}`，内嵌 `generateSvg` 240×160 SVG）→ Pattern（仅 geometric 家族显示 ShapePicker；Scale / Density / Spacing）。`handleFamilyChange`：点击其它家族套用该家族首个预设；点击当前家族且尚无 preset 时也套用首个预设（已有 preset 则不重置用户微调）。`PatternAdvancedControls` = Rotation / Complexity / Seamless tile（switch，`aria-labelledby="pattern-tile-label"`）。
- `src/lib/editor/export.ts`（Task 6 新增）：`svgToBlob(svg)`、`downloadBlob(blob, filename)`、`svgToPngBlob(svg, width, height)`（Blob URL/data URL → `Image` → `<canvas>` → `canvas.toBlob`，失败 reject）。

### 6.4 AI 助手（Task 7）

- `src/lib/assistant/schema.ts`：`assistantRequestSchema`（mode `chat|generate`、messages 1–20 条、config `patternConfigSchema`）；`patternPatchSchema`（只允许 family / preset / shape / colors / background(null=透明) / spacing / scale / density / rotation / complexity / tile / width / height / seed，strict，preset 必须存在，seed 经 `seedSchema` 归一化）；`chatModelResponseSchema` / `generateModelResponseSchema` / 前端响应/错误 schema。
- `src/lib/assistant/patch.ts`：`applyAssistantPatch(current, patch)`（preset 为基准保画布；仅 family 变更自动该家族首个预设；`background: null` 删除背景；最终 `patternConfigSchema.safeParse`；返回 `{ config, changes }` 或 `null`）；`describePatternChanges(before, after)` 生成 `Family → Memphis` 等摘要（顺序：style、family、preset、colours、background、shape、spacing、scale、density、rotation、complexity、tile、canvas、seed）。
- `src/lib/assistant/prompt.ts`：基于 `PATTERN_FAMILY_LIST` / `PATTERN_PRESETS` / `PATTERN_PALETTES` 动态拼系统提示（Chat 返回 `{reply,patch}`；Generate 返回 `{config}`，透明背景省略 `background`）；`buildDeepSeekMessages()` 把当前完整配置放入 system 消息。
- `src/lib/assistant/server.ts`：`handleAssistantRequest(request, env, fetchImpl = fetch)`（纯 Request/Response，可单测）；校验方法/大小/JSON/Zod/最后一条为 user；读取 `env.DEEPSEEK_API_KEY`（缺 503）、`DEEPSEEK_MODEL`、`DEEPSEEK_BASE_URL`；调用 DeepSeek（`response_format: json_object`，Chat max_tokens 900 / Generate 1400，temperature 0.5 / 0.8，AbortController 25s）；解析 JSON（容忍 ```json 围栏）→ 校验 → Chat 验证 patch 可套用 / Generate 验证 `preset` 存在且 family 匹配；失败附带纠错反馈重试 1 次；错误码：405/400/413/503/504/502/500，带 `cache-control: no-store`；**故意未做 IP/额度限制**（用户要求）。
- `src/lib/assistant/client.ts`：`requestAssistant(input)` POST `/api/assistant`；`AssistantRequestError(status)`；解析 chat/generate 响应及错误。
- `worker/index.ts`：path 为 `/api/assistant`（或带尾斜杠）走 `handleAssistantRequest`，其余 `env.ASSETS.fetch`；`Env extends AssistantEnv { ASSETS }`，不引入 `@cloudflare/workers-types`。
- `src/store/assistant-store.ts`：状态 `messages`、`draft`、`generateMode`、`pending`、`error`、`lastFailedRequest`、`lastApplied`；actions `setDraft`、`setGenerateMode`、`send(text?)`、`retry()`、`applyGenerated(messageId)`、`undoLastApply()`、`reset()`。历史最多带最近 12 条；请求 token 防竞态；Chat 成功自动 apply patch 并设 `lastApplied`；Generate 仅入消息；错误保留用户消息 + Retry。
- `src/components/editor/assistant-panel.tsx`：`role="log" aria-label="AI conversation"`；消息 `data-role=user|assistant`、Generate 消息 `data-mode="generate"`；示例提示 chips 填 draft；代码块 `aria-label="Generated pattern configuration"`，Copy（`copyToClipboard`，1.6s Copied）/ Apply to generator / Undo；Chat 显示变更摘要 + Undo；错误 `role="alert"` + Retry；输入框 `aria-label="Message AI assistant"`（label sr-only），Enter 发送、Shift+Enter 换行、maxLength 2000；底部 `Switch labelledBy="pattern-generate-mode-label"` 文案 `Generate mode`，右侧状态 `Chat & adjust` / `Config code only`；Generate 时显示说明文案；`data-testid="generator-preview"` / `svg-output` 未动。
- `src/lib/editor/clipboard.ts`：共享复制 helper（原 `generator-editor.tsx` 内部实现移出）。

---

## 7. Showcase 页面（Task 5 新增）

- 数据层 `src/lib/showcase.ts`：
  - `SHOWCASE_SEEDS = ["lumen", "orbit", "tide"] as const`
  - `buildShowcaseCard(generator, style, seeds)`：对每个 seed 以 `{ ...getStylePreset(generator, style), seed }` 调 `generateSvg`，返回卡片元数据、3 色 swatches、previews。
  - `buildShowcase(seeds?)`：4 个生成器 section，每 section 6 个 style card。
- 页面 `src/app/showcase/page.tsx`（Server Component，静态预渲染）：
  - `PageHeader`（标题 “Art-directed, out of the box”，badge “24 curated presets”，描述、按钮 “Open a generator”），页头下方 `StyleGuide` 展示 6 风格色板与 tagline。
  - 每个生成器一个 `<section id={generator}>`（blob/wave/gradient/pattern 锚点），标题/编号/描述 + “Open generator” 链接；`lg:grid-cols-2 2xl:grid-cols-3` 卡片网格。
  - 每张卡片：1 张主预览（aspect 3:2，seed badge）+ 2 张小预览 + 风格名/tagline/描述/swatches + “3 seeds” badge + “Customise” 链接回 `/generators/{id}`。
  - 全部 72 张 SVG 直接内联在 HTML 中（`dangerouslySetInnerHTML`）；当前 `out/showcase/index.html` ≈ 1.1 MB，gzip ≈ 185 KB。若未来要减重可改为缩略种子数量、客户端懒加载或外置 SVG 资源（目前未做，属于已知取舍）。
  - 不手写示例图，全部由引擎 + 预设实时生成，因此也充当视觉回归页。
- 导航接入：
  - `src/config/navigation.ts`：Explore 下拉新增 `{ label: "Showcase", href: "/showcase", description: "Every generator in six styles" }`；Footer Product 新增 `{ label: "Showcase", href: "/showcase" }`。
  - `src/app/sitemap.ts`：staticRoutes 加入 `/showcase`，priority 0.8。
  - `src/app/generators/page.tsx` 已显示 `${availableCount} available`（4 available）；Task 6 起 pattern 标题为 "Pattern Studio"，描述含 SVG/PNG 导出与无缝图案。
  - Task 6 未改 Showcase 结构：pattern section 仍是 `geometric` 家族 × 6 个旧风格 × 3 seeds（id 为 `pattern-tile-*`）。首页 `GeneratorShowcase` 的 pattern 卡片缩略图改为实际引擎生成的 Memphis `confetti-club` 图案（`GeneratorPreview` 中 `PatternPreview` 实时调用 `generateSvg`）。

---

## 8. 测试体系与最近验证记录

### 8.1 测试文件（19 个文件，348 项，全部通过）

引擎层 10 个文件 223 项：

- `src/engine/__tests__/engine.test.ts`（29）
- `src/engine/__tests__/validation.test.ts`（29）
- `src/engine/__tests__/styles.test.ts`（25，Task 5 新增）
- `src/engine/__tests__/pattern-studio.test.ts`（71，Task 6 新增：8 家族合法性/确定性/互异、seed/palette/背景透明/scale/spacing/density/rotation/complexity/tile、24 预设与 12 调色板）
- `src/engine/__tests__/pattern.test.ts`（13）
- `src/engine/__tests__/random.test.ts`（12）
- `src/engine/__tests__/blob.test.ts`（11）
- `src/engine/__tests__/gradient.test.ts`（11）
- `src/engine/__tests__/wave.test.ts`（11）
- `src/engine/__tests__/svg.test.ts`（11）
- 辅助：`src/engine/__tests__/helpers.ts`（`findXmlProblems`、`expectValidSvg`、`pathNumbers`、`pathPoints`）

编辑器 / store / Showcase / AI 助手 9 个文件 125 项：

- `src/lib/editor/__tests__/config.test.ts`（29）
- `src/lib/editor/__tests__/style-presets.test.ts`（18，Task 5 新增）
- `src/components/editor/__tests__/generator-editor.test.tsx`（28；jsdom，文件首行 `// @vitest-environment jsdom` + `@testing-library/jest-dom/vitest`）
- `src/components/editor/__tests__/pattern-studio.test.tsx`（9，Task 6 新增；jsdom，mock `@/lib/editor/export`：默认 Preview tab / Code 切换、控件标题顺序、8 家族逐一检查、预设切换保画布、调色板与颜色编辑、透明背景、Randomize/Reset、seed 复现、tile 与高级参数、PNG 导出调用）
- `src/store/__tests__/editor-store.test.ts`（10）
- `src/lib/__tests__/showcase.test.ts`（4）
- `src/lib/assistant/__tests__/patch.test.ts`（9，Task 7 新增：patch schema 严校验、预设/家族/透明背景合并、不可变性与变更摘要）
- `src/lib/assistant/__tests__/server.test.ts`（11，Task 7 新增：请求校验/413/503、DeepSeek 请求体与目录提示、fenced JSON、无效 patch/无法套用/不匹配 Generate 的重试与 502、网络失败快速 502）
- `src/components/editor/__tests__/assistant-panel.test.tsx`（7，Task 7 新增；jsdom，mock client 与 clipboard：仅 Pattern 有 AI tab、Chat 应用+Undo、无 patch 不改配置、Generate 复制/应用/Undo、关掉 Generate 恢复 Chat 且保留历史、错误 Retry 不重复用户消息、示例草稿跨 tab 保留）

Task 5 新增测试覆盖：

- 6 风格元数据完整唯一、24 套 preset 全部 schema-valid、每生成器内 preset 互异；
- 每生成器 × 风格输出合法/确定、同 seed 不同风格输出不同、各风格元素 id 命名空间隔离且所有 `url(#…)` 引用可解析；
- Blob `texture` 开关添加 `feTurbulence` 颗粒；
- Gradient/Wave 风格化 paint server / 滤镜期望；
- 引擎省略 `style` 默认 `minimal`；Blob 默认 `texture: false`；
- `DEFAULT_STYLE = "vibrant"`、`createDefaultConfig` 独立副本、`EDITOR_PALETTE` 覆盖所有风格池；
- `applyStylePreset` 保留宽高与 seed、恢复参数；
- `randomizeConfig` 保留风格并从该风格池取色；
- store 的 `setStyle` / `reset` / `randomize` / `resetAll` 行为；
- Showcase 数据覆盖 4×6、每卡 3 例均合法且确定；
- UI 风格选择器切换（保留宽高/seed、`aria-pressed`、输出同步）、Randomize 保留风格、Reset 恢复当前风格 preset、Blob Grain texture 开关。

### 8.2 最近一次验证（Task 7，2026-12-30 21:00 左右）

- `pnpm format` + `pnpm check`：通过（`next typegen`、`tsc --noEmit`、ESLint、Prettier check、Vitest **19 files / 348 tests passed**）。
- `pnpm build`：通过（Next 16.5.3 静态导出 31 个页面）。
- `pnpm exec wrangler deploy --dry-run`：通过，读取 `out/` 189 文件并打包 Worker（绑定 `ASSETS`；`DEEPSEEK_API_KEY` 为本地 Secret，不写入代码）。
- 本地真实模型联调（`pnpm exec wrangler dev --ip 127.0.0.1 --port 8787`，`.dev.vars` 中配置真实 key，测完已停服）：
  - `POST /api/assistant` Chat：HTTP 200，约 0.9s；请求 "sparse purple Memphis... transparent background" 返回合法 patch（`family: memphis`、`preset: confetti-club`、`colors` 4 色、`background: null`、`density: 0.3`）。
  - Generate：HTTP 200，约 0.9s；返回完整 config（`family: minimal`、`preset: ink-rings`、`rotation: 12` 等），通过 `patternConfigSchema` 与 preset/family 校验。
  - 首页、`/generators/pattern/` 同源均 HTTP 200。
- 浏览器端到端 QA（Chromium + Playwright 指向本地 `wrangler dev`，截图/脚本在 `/root/.codebuddy/artifact/2f8a7d30-9c21-4f0b-1da7-6c7d6677a000/qa/ai-*.png` 等，非项目源码）：
  - AI 面板位于右侧 `Controls / AI assistant` tab 下，默认 Controls 不受影响；旧测试全绿。
  - Chat：真实请求生成 Memphis 稀疏透明图案，预览/代码/徽章即时更新（`pattern-memphis-tile-*`），摘要与 Undo 出现，Undo 恢复字节一致；第二轮回 Retro + Groovy Sun + seamless tile 成功，切回 Controls 时家族按钮与 Seamless tile 开关同步为选中/开启。
  - Generate：真实请求返回 JSON 仅展示不改预览；Copy 写入剪贴板且内容与代码块一致；Apply 后预览切换到对应家族，Applied 禁用并可 Undo 恢复；关闭 Generate 后占位符恢复 Chat 且历史保留。
  - 移动端 390px 真实 Chat 请求正常回复；375/390/768/1024/1280/1440/1920 打开 AI 面板横向溢出均为 0；无 console/pageerror。
  - 回归：Blob / Wave / Gradient 仍无 AI tab、Controls 正常、无溢出；首页 Pattern Studio 卡片与 `/showcase` 正常无报错。
  - 唯一脚本层面小插曲：首次自动化读取 Copy 按钮文案过早（400ms 即读），单独复测确认 100–1000ms 内为 "Copied"、1.6s 后恢复 "Copy"，剪贴板内容正确（非产品缺陷）。
- 生产部署注意：代码推送到 GitHub 后 Cloudflare 自动 `pnpm build` + `npx wrangler deploy`；必须在 Cloudflare 设置 Secret `DEEPSEEK_API_KEY`，否则 `/api/assistant` 返回 503 "AI assistant is not configured yet."（静态页面不受影响）。`.dev.vars` 未提交、key 不在仓库中。

---

## 9. 常用命令与发布流程

在 `/workspace/svg-studio` 下：

```bash
pnpm install          # 安装依赖（只用 pnpm）
pnpm dev              # 本地开发 http://localhost:3000
pnpm typecheck        # next typegen && tsc --noEmit
pnpm lint             # eslint .
pnpm lint:fix
pnpm format           # prettier --write .
pnpm format:check
pnpm test             # vitest run（348 tests）
pnpm test:watch
pnpm check            # typegen + tsc + eslint + prettier --check + vitest
pnpm build            # 静态导出到 out/
pnpm start            # 用 scripts/serve-static.mjs 预览 out/
pnpm export:offline   # next build + scripts/make-offline.mjs → offline/（file:// 相对路径）

# Task 7：带 AI 的本地与部署（真实 key 放 .dev.vars，已被 gitignore）
printf 'DEEPSEEK_API_KEY=sk-...\n' > .dev.vars
pnpm build && pnpm exec wrangler dev        # 本地静态页 + /api/assistant（真实 DeepSeek）
pnpm exec wrangler deploy --dry-run         # 干跑验证 Worker + out/
# 生产：Cloudflare Workers → web-svg → Settings → Variables and Secrets 添加 Secret DEEPSEEK_API_KEY
```

注意：`pnpm check` 中 Prettier 是 `--check`，改完文件先 `pnpm format` 再 check。

### 刷新离线 zip

离线 zip 的内容必须是 `offline/` 目录**内部**（根下有 `index.html`，不要多包一层 `offline/`）：

```bash
cd /workspace/svg-studio/offline
rm -f /workspace/svg-studio-static.zip
zip -r -q /workspace/svg-studio-static.zip .
# 验证：unzip -l /workspace/svg-studio-static.zip | head
```

（`rm` 仅针对待重新生成的交付物 zip，不是用户源文件。）

### 发布到在线

```bash
cd /workspace/svg-studio
pnpm build
node /root/.codebuddy/skills/sites/scripts/publish.js \
  --dir /workspace/svg-studio/out --language static
```

- 发布脚本返回 `{"shareLink":"https://a312ec934a6473a83.app.workbuddy.host/?sharecode=FZA5YIEIYZ","verified":true}`。
- 该链接带 sharecode；访问子页可直接拼接查询串，例如 `/showcase/?sharecode=FZA5YIEIYZ`。
- 发布后交付时通常同时提供：在线链接 + `/workspace/svg-studio-static.zip`，最终调用 `present_files`。

### 浏览器 QA 常用方式

- 用 Python Playwright（已安装）+ `/usr/bin/chromium`（启动参数 `--no-sandbox`）。
- 静态 `out/` 可用 `python3 -m http.server 4173 -d out` 在后台预览，但注意验证后停掉；页面路径带尾部斜杠（`trailingSlash: true`）。
- QA 至少检查：`scrollWidth - clientWidth`、console error / pageerror、桌面 1440 与移动 390 视口、`/showcase` 以及四个编辑器的风格切换预览（`[data-testid="generator-preview"]`）。

---

## 10. 当前状态 / 未完成与候选后续

### 已完成且有测试/验证

- 首页、生成器索引、四个生成器编辑器、风格系统与 24 套预设、Showcase、离线包、在线发布。
- 所有 31 个静态路由可构建（其中 `/generators/[slug]` 的 available 为 blob/gradient/pattern/wave；planned 生成器仍为占位：grid/icon/chart/illustration；其余模板、gallery、pricing、docs、blog、guides、faq、about、contact、brand、changelog、legal 页面均为早期占位）。
- 本次交接时没有待修复错误，也没有未提交的半成品改动（Task 7 已随文档提交并推送；如需生产 AI，记得确认 Cloudflare Secret `DEEPSEEK_API_KEY` 已配置）。

### 尚未做 / 可考虑（并非已批准范围，新对话需先确认）

- 其余生成器（Grid & Dots、Icon Set Builder、Chart Primitives、Abstract Shapes）的引擎与编辑器。
- 真正的 Templates / Gallery / Docs / Pricing 等功能页（目前占位）。
- 分享 URL / 从链接恢复配置、CSS/React 组件导出等已有 README “plannedFeatures” 提及的方向（PNG 导出已在 Task 6 实现，但目前导出的是整幅画布/单 tile 的 SVG 栅格化）。
- Showcase 体积优化（如 72 张内联 SVG 的 1.1 MB HTML / 185 KB gzip 若成为问题）。
- 深色模式（当前设计明确 light-only，README 已说明）。
- AI 助手后续（新对话先确认范围）：匿名额度/IP 限流与账号体系（本次用户明确暂不做）；把 AI 扩展到 Blob/Wave/Gradient（目前仅 Pattern Studio）；流式输出；把 AI 生成配置保存/分享；自由 SVG 模式（模式 B，当前仅模式 A 配置补丁）。

---

## 11. 已知坑与编辑注意事项

1. **风格默认值分层**：引擎 schema 默认 `style: "minimal"`，编辑器默认 `DEFAULT_STYLE: "vibrant"`。改引擎默认会破坏旧引擎测试和旧配置渲染；若要改编辑器默认，只改 `src/lib/editor/config.ts`，并同步检查 `DEFAULT_CONFIGS`、store 测试与 UI 测试。
2. **`EDITOR_PALETTE` 下标类型**：文件里现在是 `const PALETTE_EXTRA = ...; export const EDITOR_PALETTE = ["#7c3aed", "#2f6bff", ...PALETTE_EXTRA] as const;`。不要改回 `string[] as readonly [string, string, ...string[]]`（会报 TS2352）；`pickUnusedColor` 与测试依赖 `[0]`/`[1]` 为 `string`。
3. **旧测试细节依赖**：
   - Minimal 风格保留旧几何/结构（Blob 单 path、Wave 每层扁平 path、Gradient 单定义 + 全屏 rect + `gradient-fill-` 前缀、Pattern 4 shape/cell 与旋转 0 无 transform 等）。
   - `wave.test.ts` 依赖 `amplitude=0` 时曲线退化为与 seed 无关的直线。
   - `generator-editor.test.tsx` 的 wave/pattern/渐变断言依赖编辑器默认 `vibrant` 下的 `path` 数量、`circle` 数量、`linearGradient`/`radialGradient` 等结构；改动默认风格或渲染结构时先跑全量测试。
4. **新增路由**：`typedRoutes` 开启，新页面需要存在后才能被 `AppLink` 类型检查；`AppLink` 内部已统一 `href as Route`。
5. **`next typecheck` 前先 typegen**：脚本已带 `next typegen`，不要绕过脚本直接 `tsc`。
6. **UI 文案/无障碍**：StylePicker 按钮无障碍名是风格名（`Minimal`、`Vibrant`、…），Blob 纹理开关是 `role="switch"` + `aria-labelledby="blob-texture-label"`（名称 “Grain texture”）。
7. **生成引擎纯净性**：`src/engine` 不要引入 React/Next/浏览器 API、不要用 `Math.random`/`Date.now`；需要随机一律走 `createRandom(seed)`；需要唯一输出 id 一律用 `seedSuffix`/风格后缀机制。
8. **Showcase 生成 72 张 SVG**：构建时同步渲染，单测 `showcase.test.ts` 会重复生成多次；新增风格或修改预设时注意测试耗时仍在可接受范围（当前整套测试约 2–3 秒）。
9. **不要提交 `out/`、`offline/`、`.next/` 之外多余临时脚本到 `src/`**；项目没有把 QA 脚本放进仓库（脚本在 artifact 目录）。改完交付前先删临时文件/确认只留交付物。
10. **Pattern Studio 与旧行为兼容**：`family` 默认 `"geometric"`，走原 6 风格渲染器；新家族不读取 `style` 的视觉分支（但仍保留该字段用于校验/幂等）。`setStyle()`（切换顶部 Style）会把任意 Pattern 家族重置为对应风格的 `geometric` 预设并清掉 `preset` id——这是为复用现有 store/风格系统的已知取舍，若要保留家族需改 `setStyle` 或 UI 在 Pattern 上隐藏风格选择器，改前先与用户确认。
11. **Pattern 预设与缩略图**：预设缩略图在 `PatternControls` 内用 `useMemo` 实时 `generateSvg("pattern", patternPresetToConfig(preset, { width:240, height:160, tile:false }))`，切换家族才重算；`aria-label` 用预设名（如 `Confetti Club`），测试用 `getByRole("group", { name: "Pattern presets" })`。家族按钮无障碍名见 `PATTERN_FAMILY_INFO[*].name`（`Islamic Geometry` 带空格）。
12. **PNG 导出**：`svgToPngBlob` 依赖浏览器 `Image` + `<canvas>` + `canvas.toBlob`，只在浏览器可用；jsdom 测试通过 `vi.mock("@/lib/editor/export")` 验证调用参数，真实栅格化仅在 Chromium QA 验证过。`file://` 离线模式下 Blob URL 可用性未单独测试；导出失败会显示 inline `role="alert"`，不会破坏 SVG 下载。
13. **编辑器测试细节**：`generator-editor.test.tsx` 的旧断言仍依赖 `data-testid="svg-output"` 在默认 Preview 视图下可读取（Code panel 用 `hidden` 而非卸载）、`getByRole("heading", { name: "Live preview" })` / `"Controls"`、`slider` 名称与 `responsive` 文本；新 `AdvancedSection` 为 `<details open>`，高级滑块/开关在 DOM 中可见（jsdom 下不受折叠影响）。`RangeControl` 的 range input 在真实浏览器被自定义样式隐藏，Playwright 操作时用带 `value` 后缀的 number input（`getByLabel("Rotation value")`）或 `fireEvent.change`。
14. **AI 助手密钥与部署**：`DEEPSEEK_API_KEY` 只能放 Worker Secret（本地 `.dev.vars`，均已忽略）；不要写进前端、`wrangler.jsonc` 或文档。没有 Secret 时接口 503，UI 显示错误与 Retry，静态站不受影响。`pnpm dev`（Next dev）没有 Worker，本地测 AI 必须 `pnpm build && pnpm exec wrangler dev`；纯静态/离线包中 AI 请求会失败。
15. **AI 输出校验与重试**：DeepSeek 仅 `response_format: json_object`，不是严格 JSON Schema；系统提示、Zod、`applyAssistantPatch` / `validateGeneratedConfig` 与“纠错重试 1 次”共同兜底。不要绕过 `patternPatchSchema`/`applyAssistantPatch` 直接把模型字段写进 store；`generate` 响应必须校验 `preset` 存在且 family 匹配（透明背景在 generate config 中省略 `background`，在 patch 中用 `null`）。
16. **AI 面板测试细节**：`assistant-panel.test.tsx` 同时 mock `@/lib/assistant/client`（保留 `AssistantRequestError` 等 actual 导出）与 `@/lib/editor/clipboard`；`requestAssistant` 的 mock 若被重试调用两次，需用 `mockImplementation` 每次返回新的 `Response`（同一 `Response` body 只能读一次，否则会被误判为上游失败）。AI tab 默认不挂载，只在点击 `AI assistant` 后渲染，所以旧 `headingOrder()` 测试不受影响；`pattern-studio.test.tsx` 仍依赖默认 Controls 面板与 `svg-output`。
17. **不做 IP/额度限制是当前产品决定**：`handleAssistantRequest` 只做请求体 128KB、消息 20 条、25s 超时、max_tokens 等保护；用户明确暂不加入按 IP 限流，且测试时不想被限。后续若公开推广，需先加 Cloudflare Rate Limiting / KV 限额与账号，再评估成本风险。

18. **交接文档自身不在构建路径**（`HANDOFF.md` 位于项目根，非 `src`）；不影响 Next 构建与 Prettier（若 `pnpm format` 会格式化 md，属正常）。

---

## 12. 关键文件快速索引

| 想看什么                                        | 文件                                                                                                     |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 整体说明、设计 tokens、命令                     | `README.md`                                                                                              |
| 引擎公共 API / 导出                             | `src/engine/index.ts`                                                                                    |
| 类型与生成器契约                                | `src/engine/types.ts`                                                                                    |
| 6 风格定义与元数据                              | `src/engine/styles.ts`                                                                                   |
| 24 套预设 / 配色池                              | `src/engine/presets.ts`                                                                                  |
| 共享 SVG 渐变/滤镜/纹理                         | `src/engine/style-kit.ts`                                                                                |
| 颜色工具                                        | `src/engine/color.ts`                                                                                    |
| 种子随机                                        | `src/engine/random.ts`                                                                                   |
| Blob 渲染                                       | `src/engine/blob/generator.ts` + `schema.ts`                                                             |
| Wave 渲染                                       | `src/engine/wave/generator.ts` + `schema.ts`                                                             |
| Gradient 渲染                                   | `src/engine/gradient/generator.ts` + `schema.ts`                                                         |
| Pattern 渲染 / 家族 / 预设                      | `src/engine/pattern/generator.ts`、`families.ts`、`presets.ts`、`schema.ts`                              |
| Pattern Studio 交互测试                         | `src/engine/__tests__/pattern-studio.test.ts`、`src/components/editor/__tests__/pattern-studio.test.tsx` |
| SVG / PNG 导出工具                              | `src/lib/editor/export.ts`                                                                               |
| 编辑器默认值 / 风格切换 / 随机化 / Pattern 预设 | `src/lib/editor/config.ts`                                                                               |
| 编辑器 store                                    | `src/store/editor-store.ts`                                                                              |
| 编辑器外壳                                      | `src/components/editor/generator-editor.tsx`                                                             |
| AI 助手服务端 / Worker                          | `worker/index.ts`、`src/lib/assistant/{server,schema,prompt,patch,client}.ts`                            |
| AI 助手面板 / store                             | `src/components/editor/assistant-panel.tsx`、`src/store/assistant-store.ts`                              |
| AI 助手测试                                     | `src/lib/assistant/__tests__/*`、`src/components/editor/__tests__/assistant-panel.test.tsx`              |
| Cloudflare 配置                                 | `wrangler.jsonc`                                                                                         |
| 风格选择器                                      | `src/components/editor/style-picker.tsx`                                                                 |
| Blob 纹理开关                                   | `src/components/editor/blob-controls.tsx`                                                                |
| Showcase 数据 / 页面                            | `src/lib/showcase.ts`、`src/app/showcase/page.tsx`                                                       |
| 导航 / sitemap / 生成器注册表                   | `src/config/navigation.ts`、`src/app/sitemap.ts`、`src/config/generators.ts`                             |
| 测试辅助（SVG 合法性与 XML 检查）               | `src/engine/__tests__/helpers.ts`                                                                        |
| 离线脚本 / 静态服务器                           | `scripts/make-offline.mjs`、`scripts/serve-static.mjs`                                                   |

---

_如新对话需要继续视觉迭代：优先看 `/showcase` 与 24 张编辑器预览截图，再对照 `presets.ts` 与各 `generator.ts` 的风格分支调整；每次改动后跑 `pnpm check`、`pnpm build`，再按第 9 节刷新离线包并发布。_
