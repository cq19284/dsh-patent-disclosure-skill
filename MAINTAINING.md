# DSH 插件维护方案

本文说明这个插件的版本边界、上游同步、DSH 兼容性、发布与安全维护方式。
上游技能和 DSH 包装层是两个独立的维护对象，不要把两者混成一个版本。

## 1. 版本与目录边界

| 对象 | 版本来源 | 说明 |
|---|---|---|
| DSH 包装插件 | `package.json` 的 `version` | 本仓库自己的 SemVer，首次发布为 `1.0.0` |
| 内置专利技能 | `vendor/patent-disclosure-skill/SKILL.md` 的 `version` | 当前为上游 `5.7.0`，与包装插件版本分别管理 |
| 上游快照 | `UPSTREAM.json` 的 `commit` | 当前固定为 `ac443e771652cf9ba986a7bf731e01f73d397cfe` |

目录职责：

- `lib/index.js`：DSH 技能提供者，只负责把内置技能注册进 `ctx.skills`。
- `locale/`、`icon.svg`、`docs/`：插件在 DSH 插件页的标题、描述、图标和详情图。
- `vendor/patent-disclosure-skill/`：上游仓库的完整未修改快照，不要在这里做本地修补。
- `scripts/sync-upstream.mjs`：按上游 commit 重新下载并替换快照。
- `test/`：提供者、元数据、上游快照一致性和打包内容的自动检查。
- `.github/workflows/ci.yml`：每次 push / PR 的测试与打包检查。

上游问题的修复应提交给
[handsomestWei/patent-disclosure-skill](https://github.com/handsomestWei/patent-disclosure-skill)；
只有 DSH 注册逻辑、元数据、打包与维护脚本在本仓库修改。这样下次同步不会覆盖修复。

## 2. 上游同步流程

建议至少每月检查一次上游；上游发布安全修复、路由变化或所依赖工具变化时立即检查。
插件始终固定到一个完整 commit，不跟随 `main` 自动发布，避免用户未审阅就拿到行为变化。

```sh
# 1. 只解析上游 ref，不改文件
npm run sync:upstream -- --dry-run

# 2. 同步 main，或指定标签 / commit
npm run sync:upstream -- --ref main
npm run sync:upstream -- --ref v5.7.0

# 3. 审阅变化并验证
git diff --stat
git diff -- UPSTREAM.json vendor/patent-disclosure-skill/SKILL.md
npm test
npm run check
```

同步脚本会先通过 GitHub API 把 ref 解析成 40 位 SHA，再按该 SHA 下载 tarball，
校验 `SKILL.md` 和若干关键子技能存在，最后才替换快照并写入 `UPSTREAM.json`。
需要更高 API 限额时可临时设置 `GITHUB_TOKEN`，不要把令牌写进仓库。

同步后重点检查：

1. `SKILL.md` 的 frontmatter 是否仍是单行 `name` / `description` / `version`，名称是否变化。
2. 11 个子技能的入口与资源是否仍存在，`skills/*/tools/` 的依赖说明是否变化。
3. 是否出现新的网络调用、账号、Cookie、密钥读取、安装脚本或可执行文件。
4. `npm test`、打包检查和一次真实技能加载是否通过。
5. 是否需要更新本 README 的能力列表、依赖说明或限制。

## 3. 版本规则与变更记录

包装插件使用 SemVer：

- **Patch**：包装层修复、文档、测试；不改变用户可见行为，不提高 DSH 最低版本。
- **Minor**：兼容的上游技能更新，或新增兼容的包装能力。
- **Major**：技能标识 / 包名变更、安装方式破坏性变化，或提高 DSH / Node 最低版本。

每次同步上游时，在 `CHANGELOG.md` 写清包装版本、上游技能版本、上游 commit 和
用户可见的变化。发布前执行 `git tag v<version>`，随后创建同名 GitHub Release。

## 4. DSH 兼容性

当前验证环境：

- DSH：`0.4.0-rc.2`
- `engines.dsh`：`^0.4.0-rc.2`
- Node：`>=20`
- 使用接口：`ctx.skills.registerProvider`、技能候选 / 定义结构，以及插件
  `dsh.bundle.patch` 与 `locale` / `icon` / `detail` 展示约定。

DSH 升级后的检查步骤：

1. 先读当前安装版本自带的插件、技能和升级文档，不按旧版本记忆改接口。
2. 运行 `npm test`；安装到新版本 DSH 后确认插件出现在插件页，且
   `patent-disclosure-skill` 出现在技能目录。
3. 调用一次技能，确认正文、相对路径资源基目录和子技能文件都能读取。
4. 只有实际验证通过后才调整 `engines.dsh`。预发布版本必须写出对应分支，
   例如 `^0.4.0-rc.2`；不要写会静默排除预发布版的宽泛 peer 范围。

兼容性变化优先改 `lib/index.js` 与测试，不改上游技能。若 DSH 接口尚未稳定，
宁可在新 DSH 版本上收紧 `engines.dsh`，也不要宣称未验证的版本可安装。

## 5. 本地开发与安装验证

```sh
npm test
npm run check
```

`npm test` 使用 Node 内置测试运行器，不安装依赖。`npm run check` 还会运行
`npm pack --dry-run`，确认技能、图标、详情图、契约文件和元数据都被打包。

安装验证有两种方式：

1. DSH Desktop：**插件 → 添加插件**，选择本地检出目录；
2. 命令行管理的配置：`dsh plugin --profile <profile> add "link:<绝对路径>"`。

开发者可直接对已安装 bundle 做 HMR：修改 `lib/index.js` 后重新启用该行或重载
profile；修改 `vendor/.../SKILL.md` 后发起新的查找即可看到正文变化，因为提供者
每次 `list()` / `get()` 都重读文件。若插件页未更新，先完成一次 profile 重组，
再检查图标和本地化详情。

验收标准：

- 插件页显示中英文标题、说明和图标，详情页只显示一张功能示意图且无报错；
- 技能目录只有 `patent-disclosure-skill` 一条来自本插件的候选；
- 加载结果是上游 `SKILL.md` 的正文，`resourceBase` 指向内置快照目录；
- 入口引用的 `skills/patent-disclosure/SKILL.md` 等相对资源可读取；
- 卸载或禁用插件后，技能不再出现在目录中。

## 6. 发布与分发

首次发布或后续发版的顺序：

1. 更新 `version` 与 `CHANGELOG.md`，确认 `UPSTREAM.json` 与快照一致。
2. 执行 `npm test`、`npm run check`，并在目标 DSH 版本上实际安装。
3. 提交、打标签并推送：`git tag v1.0.0 && git push --tags`。
4. 生成发布包：`npm pack`。把 `.tgz` 附加到 GitHub Release，便于无法从源码
   安装的 DSH profile 使用。
5. 若之后发布到 npm，使用 `npm publish --access public`；包名当前无运行时
   依赖，不需要去掉任何构建步骤。发布后检查 registry 的 `latest` 与实际
   tarball 可下载，再宣告可用。
6. 更新插件市场条目（见下节）与 README 的安装命令。

从 GitHub 源码安装时，pnpm 会直接读取 `package.json` 的 `dsh.bundle` 与
`files`；因此不要在仓库根添加会触发安装期的生命周期脚本，也不要让
`dsh.bundle` 消失。发布包不包含 `.git`、测试、同步脚本和 CI 文件；上游快照
里的运行所需文件、文档、许可证均保留。

### 插件市场收录（可选）

`awesome-dsh-plugin` 接受“一插件一文件”的 PR，并要求仓库声明
`dsh.bundle`、公开满 1 天、添加 `dsh-plugin` topic、真实可维护。条目格式为
`data/plugins/<owner>__<repo>.yml`，例如：

```yaml
url: https://github.com/<owner>/dsh-patent-disclosure-skill
name: <owner>/dsh-patent-disclosure-skill
category: skill
description:
  en: Chinese patent disclosure, search, layout and office-action workflows packaged as a DSH skill plugin.
  zh: 将中国专利交底、检索、布局和审查答复工作流封装为 DSH 技能插件。
```

只提交这个数据文件，不手工改生成的两个 README；描述必须与实际能力一致。
如果仓库刚创建，等满 1 天再提交，避免自动检查直接失败。使用 npm 或 Release
tarball 时，`icon` 必须是 GitHub 托管的位图，`tarball` 必须指向 GitHub Release
上的 `.tgz`，并优先固定标签而不是会随下一次发布移动的 `latest` 文件名。

## 7. CI 与质量门禁

`.github/workflows/ci.yml` 在 push 和 PR 上运行：

- Node 20 与 Node 22 矩阵；
- `npm test`（包含元数据、快照、提供者和打包清单）；
- `npm pack --dry-run`。

不依赖 npm 安装、外部账号、浏览器或网络才能跑通静态测试，因此 fork 和 PR
不会因为缺少秘密而失败。若未来加入需要浏览器的集成测试，放到单独的、
允许手动触发或定时运行的 workflow，不阻塞基础 CI。

合并 PR 前至少确认：CI 绿、测试覆盖新行为、没有改动与变更无关的上游快照、
`CHANGELOG.md` 已记录用户可见变化、许可证与归属信息未变。

## 8. 安全与供应链

- 保持零运行时依赖、零安装脚本；任何新增依赖都要说明必要性并锁定版本。
- 不提交 API key、Cookie、代理凭据、私有专利材料或 `outputs/`；仓库忽略输出目录。
- 上游脚本可访问文件、网络和浏览器，是主要审查面；每次同步都查看新增或修改的
  `tools/` 与 `requirements*.txt`，不为方便绕过人工审阅。
- 插件本身不发网络请求；如果未来加入更新检查或遥测，必须先更新 README 和插件
  描述，并提供关闭方式。
- 发布 tarball 前检查 `npm pack --dry-run` 文件列表；不要用未经审阅的 CI 缓存
  或第三方构建产物替代仓库内代码。
- 漏洞报告先私下协调，确认影响后发布补丁版本，并在 `CHANGELOG.md` 说明。

## 9. 维护节奏与退出

- **每周**：处理新 issue / PR，确认上游是否有安全相关更新。
- **每月**：跑一次同步检查与完整测试；检查 DSH 新版本的兼容性。
- **每次上游发布**：按第 2 节同步并评估是否需要发版。
- **长期无人维护时**：在 README 顶部标明状态，保留上游链接与许可证，不删除
  用户已有安装；同时停止向插件市场提交更新。
