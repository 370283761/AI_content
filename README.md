# AI 视频剧集创作平台

> 帮助创作者把故事创意或平台生成的小说章节转化为可在即梦（Seedance 2.0）逐镜头生产的视频剧集方案，并管理剧本、分镜、提示词、一致性和制作进度的 AI 创作工作台。

**当前状态**：M3.0 模型设置中心、M3.1 PlannerAgent 与 M3.2 WriterAgent 单集剧本核心切片已完成；下一步进入 M3.3 自动分镜

**版本**：V0.4 WriterAgent 剧本生成基线

**更新时间**：2026-07-30

---

## 快速导航

- [功能清单](./功能清单.md) — 功能点快速查询
- [项目结构](./项目结构.md) — 目录与模块说明
- [本地开发环境](./本地开发环境.md) — 环境搭建与启动指南
- [测试用例](./测试用例.md) — 测试用例清单
- [开发流程](./CLAUDE.md) — 7 步开发流程与协作规范
- [产品需求](./docs/MVP_REQUIREMENTS.md) — 完整 MVP 需求文档
- [技术设计](./docs/TECHNICAL_DESIGN.md) — 架构与技术方案
- [开发计划](./docs/DEVELOPMENT_PLAN.md) — 里程碑、依赖顺序、风险与首批任务
- [AI Agent 规范](./AGENTS.md) — 运行时 Agent 输入输出契约

---

## 产品定位

**目标用户**：动漫短剧创作者（MVP 首发优先）  
**核心价值**：AI 辅助 + 人机协作，从故事创意到可执行的视频生产包  
**交付物**：单集生产包（剧本 MD + 分镜 XLSX + 即梦提示词 MD/TXT + 制作进度 + ZIP 打包）

**MVP 核心链路**：

```text
故事创意（或平台生成的小说章节）
  → 剧情决策画布
  → AI 理解快照与关键剧情决策
  → 故事骨架与分集简报
  → 详细项目设定
  → 故事/角色/视觉圣经
  → 整季与分集规划
  → 单集剧本
  → 分镜镜头（8-15 个）
  → 即梦（Seedance 2.0）提示词
  → 复制到即梦生成
  → 结果回填与提示词迭代
  → 单集生产包导出（XLSX/TXT/MD/ZIP）
```

---

## 技术栈

| 层 | 技术选型 |
|---|---|
| **前端** | Next.js 14+ (App Router) + TypeScript + shadcn/ui + Tailwind |
| **后端** | Next.js Route Handlers + Prisma ORM |
| **数据库** | PostgreSQL 16 |
| **缓存/队列** | Redis 7 + BullMQ |
| **对象存储** | MinIO / S3 |
| **AI 模型** | Claude（Anthropic SDK）+ GPT-5.6（OpenAI SDK） |
| **部署** | Docker Compose（单机）|
| **测试** | Vitest + Playwright |

---

## 核心功能（MVP）

### 1. 项目管理
- 创建项目（故事创意 / 小说生成 / 小说导入三种入口）
- 项目列表与继续制作
- 自动保存（1s 节流）
- 单项目容量 1GB 限制

### 2. 内容生成与故事共创
- 小说章节生成（NovelistAgent）
- AI 理解快照（AnalystAgent）
- 高影响剧情决策（DecisionAgent，每轮最多 3 题）
- 故事骨架与分集简报（StoryArchitectAgent）
- 用户确认后映射为详细设定草稿
- 原始输入保留，不被 AI 覆盖

### 3. 故事圣经
- 故事圣经（主题、世界观、核心冲突）
- 角色圣经（外貌、性格、关系、标志物、锁定字段）
- 视觉圣经（画面风格、色彩、光线、比例）

### 4. 剧集规划
- 整季故事弧与分集卡片生成（PlannerAgent）
- 剧情一致性检查
- 单集重生成与锁定保护

### 5. 单集剧本
- 结构化场景生成（WriterAgent）
- AI 生成结果审阅、Provider/Model 运行标识与生成提醒
- 场景角色/地点引用、锁定保护和显式确认进入分镜
- 时长估算与建议镜头数
- 局部 AI 编辑（M3.2b，待开发）

### 6. 分镜与镜头
- 自动拆分镜头（StoryboardAgent，8-15 个）
- 镜头字段编辑（景别、角度、运镜、动作、表情、光线等）
- 连续性检查（ContinuityAgent）
- 生成风险提示

### 7. 提示词生成
- 即梦（Seedance 2.0）视频提示词生成（PromptSmithAgent）
- 首帧提示词生成
- 提示词版本管理
- 一键复制

### 8. 即梦生产模式
- 镜头生产状态机（待生成/已提交/已采用/待修改/已废弃）
- 生成结果上传
- 失败反馈 → 提示词自动优化（OptimizerAgent）
- 制作进度汇总

### 9. 影响传播
- 上游修改自动检测引用关系
- 影响范围提示（锁定项标记）
- 用户确认后同步未锁定内容

### 10. 导出
- 单集生产包（XLSX/TXT/MD 格式）
- 导出前检查（缺失项警告）
- ZIP 打包下载

### 11. 模型设置与运行透明
- `/settings/ai` 配置 Mock、Claude 与 OpenAI 兼容供应商
- API Key 使用 AES-256-GCM 服务端加密，页面仅显示末四位
- 为每个 Agent 任务独立设置 Provider 与 Model
- 数据库设置覆盖只读文件回退，支持显式连接测试
- 共创页与规划页标识“模拟 AI”或真实 Provider/Model

---

## 已确认的产品决策（第 20 章）

1. 视频平台：**即梦 AI**（Seedance 2.0）
2. 优先支持：**动漫短剧**
3. 内容输入：**小说生成 + 小说导入**（不支持文件上传）
4. 单集配置：**推荐模板 + 用户可配置**
5. 图片生成：**暂不支持**（仅生成提示词）
6. 导出格式：**XLSX/TXT/MD**（不含 PDF/DOCX）
7. AI 供应商：**Claude + GPT-5.6**（可配置切换）
8. 账号系统：**无需账号**（本地/单租户模式）
9. 容量上限：**单项目 1GB**
10. 内容安全：**暂不作为首发重点**
11. 故事共创：**剧情决策画布**（原始想法、AI 结构、当前决策三栏）

---

## 快速启动（本地开发）

详细步骤见 [本地开发环境.md](./本地开发环境.md)。

```bash
# 1. 安装依赖
pnpm install

# 2. 配置环境变量
cp .env.example .env
# 默认使用 MockProvider，本地开发不需要 AI API Key
# 如果要在页面保存 API Key，请设置至少 32 字符的 AI_CREDENTIALS_ENCRYPTION_KEY

# 3. 启动依赖服务（Postgres、Redis、MinIO）
docker compose up -d

# 4. 数据库迁移
pnpm prisma:generate
pnpm prisma:migrate
pnpm prisma:seed

# 5. 启动开发服务器
pnpm dev
```

访问 `http://localhost:3000`。

---

## 开发流程

本项目采用 **7 步开发流程**（详见 [CLAUDE.md](./CLAUDE.md)）：

1. **需求确认**：查阅历史 commit、功能清单、产品需求，明确边界
2. **需求拆解**：拆分为可独立验证的最小功能点
3. **需求实现**：先读后写、遵守技术方案、逐文件交付
4. **需求归档**：Git commit + 同步文档（功能清单、README 等）
5. **需求自测**：单元测试 + 手工测试 + 测试用例归档
6. **提交变更**：自查清单 + 推送代码
7. **回归检查**：影响范围分析 + 自动化/手工回归测试

---

## 文档体系

| 文档 | 说明 |
|---|---|
| [README.md](./README.md) | 本文档，项目介绍与快速启动 |
| [功能清单.md](./功能清单.md) | 功能点清单（编号 + 描述 + commit） |
| [项目结构.md](./项目结构.md) | 目录结构与模块职责 |
| [本地开发环境.md](./本地开发环境.md) | 环境搭建、端口、数据库、常见问题 |
| [测试用例.md](./测试用例.md) | 测试用例清单（含 Python 脚本路径） |
| [CLAUDE.md](./CLAUDE.md) | 开发流程与协作规范 |
| [AGENTS.md](./AGENTS.md) | AI Agent 输入输出契约 |
| [docs/MVP_REQUIREMENTS.md](./docs/MVP_REQUIREMENTS.md) | 完整 MVP 需求（22 章） |
| [docs/TECHNICAL_DESIGN.md](./docs/TECHNICAL_DESIGN.md) | 技术架构与数据模型（22 章） |
| [docs/DEVELOPMENT_PLAN.md](./docs/DEVELOPMENT_PLAN.md) | 从 M0 到 MVP 的阶段化开发计划 |

---

## 当前阶段

**M0 决策与设计**（准备阶段）✅
- [x] 需求文档 V0.3
- [x] 技术设计 V0.2
- [x] AI Agent 规范 V0.2
- [x] 开发流程文档 V0.2
- [x] M0.5 架构决策与原型基线收敛
- [x] 本地任务跟踪与 Git 基线约定

**M1 项目骨架与人工闭环**（已完成）
- [x] Next.js App Router、Prisma 与代码质量基线
- [x] Docker Compose：Postgres、Redis、MinIO
- [x] 项目 CRUD、原始输入保留、自动保存与继续制作
- [x] 故事/角色/视觉圣经、关系、地点/道具与字段锁定
- [x] 人工分集、场景、镜头编辑、排序、时长估算
- [x] 正式生产工作台本地数据模式
- [x] 分集软删除、场景/镜头拖拽排序和结构变更锁定保护
- [x] 故事、角色、视觉字段来源标记
- [x] 隔离 PostgreSQL 迁移、服务层集成测试与人工闭环 E2E

M2.1 已完成可配置 AI 网关、结构化输出校验与修复重试、AITask 追踪和 MockProvider。当前继续实现已确认的“剧情决策画布”：原始想法 → AI 理解快照 → 关键剧情决策 → 故事骨架。

M1 实施顺序与发布门禁见 [开发计划](./docs/DEVELOPMENT_PLAN.md)，已确认架构决策见 [ADR 索引](./docs/adr/README.md)。

**M2 AI 基础与故事共创画布**
- [x] AI 模型网关、结构化校验与 AITask 追踪
- [x] 剧情决策画布数据与正式三栏页面骨架
- [x] AnalystAgent 理解快照（集成测试 2/2、全套集成 18/18、E2E 2/2）
- [x] DecisionAgent 关键剧情决策（集成测试 2/2、E2E 通过）
- [x] StoryArchitectAgent 故事骨架与分集简报（集成测试 1/1、E2E 通过）
- [x] AI 工程实验台只读 Trace（`/dev/ai-lab` 已提供任务、上下文、版本、输出和修复尝试查看）
- [x] 共创结果映射为详细设定草稿（集成测试 7 文件/18 用例，E2E 2/2）

**M3 模型配置与故事到提示词**
- [x] 模型设置中心（供应商、Base URL、API Key、默认模型和 Agent 任务路由）
- [x] Mock/真实 Provider 运行状态标识与连接测试
- [x] PlannerAgent 整季规划、幂等写入、锁定保护和单集重生成核心切片
- [ ] WriterAgent 单集结构化剧本
- [ ] StoryboardAgent 自动分镜与基础连续性检查
- [ ] PromptSmithAgent、SeedanceAdapter、提示词版本和一键复制
- [ ] 多 Agent Trace、真实模型冒烟执行和固定评估样本（路由来源追踪与显式冒烟脚本已就绪）

**M4 即梦生产闭环**
- [ ] 镜头状态机
- [ ] 失败反馈优化
- [ ] 进度汇总

**M4 交付与质量**
- [ ] 导出生产包
- [ ] 连续性检查
- [ ] 影响传播
- [ ] 锁定/版本恢复
- [ ] 示例项目
- [ ] MVP 13 条验收标准通过

---

## 许可证

（待定）

---

## 联系方式

（待定）
