# 个人网文知识库统一目录格式（对接 NovGen 与多 Agent）

> 日期：2026-07-18
> 目的：用户个人域名将承载其网文设定/正文知识库，供不同 Agent（砚秋、Codex、Claude 等）
> 读取与受控修改。本规格定义统一文件目录，与 NovGen 的数据层和 claim-ledger 来源体系对齐。
> 状态：提案，待用户确认后作为导出/迁移目标格式。

## 一、NovGen 当前目录（现状，知识库需要映射的源头）

共享工作区（`%APPDATA%\omni-factory\shared_workspace` 或旧 `D:\Omni-Factory\shared_workspace`）：

| 文件 | 内容 |
|---|---|
| `auto_novel_state.json` | 管线核心状态：种子、phase、canon、卷纲、逐章正文与审批状态 |
| `authored_setting.md` | 用户逐字定稿的散文世界观（存在即权威圣经） |
| `studio_bible.json` | 生成式设定圣经（六段结构） |
| `story_canon.json` / `story_status.json` / `story_actions.json` | 故事圣经三件套（人物卡/动机/状态） |
| `world_state.json` | 长篇档案师维护的世界状态 |
| `book_meta.json` | 成品打包：简介、书名候选、标签 |
| `publishing_state.json` | 每章实时镜像（藏本"当前书"数据源） |
| `library_index.json` + `library_book_<id>.json` | 藏本归档索引与单本快照 |
| `agent_chats_index.json` / `agent_skills.json` / `agent_memory.json` | 砚秋会话/技能/记忆 |
| `novgen_spike/` | Slice 0.5 实验命名空间（books/ + runs/，不冒充正式资产） |

问题：全是面向单机单应用的 JSON 大文件，粒度粗、无跨 Agent 引用 ID、锁定信息埋在字段里。
知识库不照搬这套，而是定义规范格式，NovGen 侧写导出/迁移。

## 二、统一目录格式（知识库规范）

原则：**一实体一 Markdown 文件 + YAML frontmatter**；文件路径即引用 ID；git 即版本与权限；
静态站即访问层。与 claim-ledger 来源体系一一对应，凭证官可直接核对任何 Agent 的产出。

```text
<repo root>  →  部署为静态站（kb.<你的域名>）
├── index.md                      # 书目总览
├── style/
│   ├── profile.md                # 文风画像（2026-07-17 版即首个内容）
│   └── exemplars.md              # 授权范本节选（含禁抄专名清单）
└── books/<book-slug>/            # 一书一目录，如 books/forgotten-13th-day/
    ├── book.md                   # 书籍卡：书名、题材、目标章数/字数、平台、连载状态
    ├── charter.md                # 创作宪章：种子原句、硬标签、文风约束、市场档位
    ├── endings/                  # 终局簿，一结局一文件（= ending:<id>）
    │   └── main-ending.md        #   frontmatter: locked: true
    ├── facts/                    # 权威事实，一事实一文件（= fact:<id>）
    │   └── rusting-key.md        #   locked / earliestReaderChapter / leakMarkers / contradictionMarkers
    ├── characters/               # 人物卡，一人一文件（= role:<id>）
    │   └── lin-yan.md            #   人设、长期目标、knownFactIds、beliefs、声口
    ├── foreshadow/               # 伏笔台账，一伏笔一文件（= foreshadow:<id>）
    │   └── second-shadow.md      #   表层解释/真实含义/知情者/首现章/计划揭晓区间/兑现状态
    ├── outline/                  # 规划工件（= contract:）
    │   ├── volumes.md            #   卷纲总表
    │   └── v01/ch-0001.md        #   章契约：objective/mustHappen/forbiddenFacts/hook
    ├── chapters/                 # 已定稿正文（= prior:<n>）
    │   └── ch-0001.md            #   frontmatter: version/publishedAt/平台状态；正文即内容体
    ├── inventions.md             # 已采纳新发明清单（= invention:<ch>:<n>，追加式）
    ├── summaries/                # 叙事摘要：batch-001.md / v01.md（五章休整与卷末产物）
    └── ledger/                   # 只读诊断（可选）：各章 claim 对账与审查结论存档
```

### Frontmatter 通用字段

```yaml
---
id: fact:rusting-key          # 全局引用 ID，与 claim-ledger 来源体系同名
locked: true                  # 锁定项只有用户可改（对应 spec v0.2 §14.2）
version: 3
updatedAt: 2026-07-18
updatedBy: user | yanqiu | codex | claude
---
```

事实类另有 `earliestReaderChapter` / `leakMarkers` / `contradictionMarkers`；
章节类另有 `chapterIndex` / `publishedAt` / `platformVersion`。

## 三、读写协议（多 Agent 安全）

1. **读**：静态站直读（任何 Agent 一个 HTTP GET；raw markdown 可解析 frontmatter）。
2. **写**：一律走 git commit/PR，不做网站表单写入——每个 Agent 都会用 git，历史即审计。
3. **锁**：`locked: true` 的文件 Agent 只能提 PR 不能直接改；CI 校验（后续可加）：
   锁定文件变更必须由用户合并；`id` 不可变更；引用的 id 必须存在（链接完整性）。
4. **正文引用核对**：正文中的高风险主张按 claim-ledger 规则引用 `fact:` / `contract:` /
   `prior:` / `invention:` id——NovGen 凭证体系可直接以知识库为权威索引运行。

## 四、部署建议

- git 仓库（GitHub/Gitee 私有均可）+ 静态托管（Cloudflare Pages / GitHub Pages），
  域名 CNAME 指向即可；纯静态无后端、零维护。
- 若要好看的浏览界面，套一层静态站生成器（VitePress 最顺手，Vue 生态同款）；
  Agent 读 raw 文件，人读渲染页，互不干扰。

## 五、NovGen 对接路径

1. 近期：spike 的 `SPIKE_SAMPLE_BOOK`（facts/characters/chapters 契约）与本格式字段一一对应，
   可写一个导出器把样书吐成规范目录，作为知识库首个真实内容验证格式。
2. Slice 3（分层记忆）落地时，故事权威记忆/人物/伏笔/摘要的持久化形态直接采用本格式，
   共享工作区保留为运行时缓存，知识库为可发布快照。
3. 《冥渊幽舫》等既有作品可按同格式手工/半自动整理入库。

## 六、存储决策（2026-07-18 用户拍板，同日修订）

**单一 GitHub 私有仓库**（不做每书一仓），顶层 `novel/` 文件夹按书分目录，每书目录内
为 §二 规范结构（设定 + 正文）；`style/` 等共享资产与 `novel/` 平级：

```text
<私有仓库>/
├── novel/
│   ├── <book-slug-1>/        # 即 §二 的 books/<slug> 内部结构
│   └── <book-slug-2>/
└── style/                    # 文风画像与范本（跨书共享）
```

**只存最新版（2026-07-18 用户拍板）**：每本书的设定与正文文件只保存最后定稿，
不做 v1/v2 文件堆叠；历史版本、回滚与 diff 全部由 git 提交记录承担（每次 kb_push
一个 commit）。砚秋对设定与正文文件是**可改写**的——rewrite_chapter / update_canon
等操作定稿后直接覆盖对应文件再推送；仅 `locked: true` 项（终局簿、用户文字锁）
保持"用户解锁或 PR 批准"的更严路径。frontmatter 的 version 字段只作递增计数，
不对应多份文件。§二目录中的 `ledger/` 诊断存档相应改为可选且默认不入库。

**砚秋必须具备的能力（Slice 2 落地，五处同步进工具白名单）**：
- `kb_pull`：拉取/读取仓库中任一本书的设定与正文（开书调研、跨书查设定、恢复）；
- `kb_push`：把本地已定稿资产按规范目录导出并 commit+push（每章正式提交后自动或按指令）；
- 底层走系统 git + OS 凭据管理器中的 GitHub PAT（沿用 keyring 模式，凭据不进日志/prompt）；
- 受权限模式管控：step 模式下 push 前请示，auto 模式自动推送；工具日志人话化照旧。

架构为 **local-first + push-behind**：

- 本地共享工作区仍是运行时真相（`atomic_write` 原子落盘、断网可写、断电可恢复，不变）；
- 每章正式提交**之后**，同步器把变更导出为规范目录并 git commit + push（git commit 天然是
  多文件原子事务，正文+台账+伏笔一次入库；每章一 commit 实现 spec v0.2 §14 版本原则）；
- 断网只影响推送不影响写作，恢复后补推；`locked: true` 项 Agent 只能提 PR 由用户合并。
- 明确认知：收益是**异地备份/版本史/多 Agent**，不是省本地空间（全书文本仅几十 MB）。

落地排期：Slice 2/3 正式化时实现同步器；前置仅需 GitHub PAT 入 OS 凭据管理器（沿用
keyring 模式）；push 类能力按五处同步进砚秋工具白名单并受权限模式管控。

## 七、待用户确认

- 域名（用户表示之后确认）与站点聚合方式。
- 是否需要先写样书导出器把《全城都忘了第十三天》资产吐成首个规范目录验证格式。
