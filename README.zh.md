# DeepSeek Harness 专利交底技能

[![CI](https://github.com/cq19284/dsh-patent-disclosure-skill/actions/workflows/ci.yml/badge.svg)](https://github.com/cq19284/dsh-patent-disclosure-skill/actions/workflows/ci.yml)
[![GitHub release](https://img.shields.io/github/v/release/cq19284/dsh-patent-disclosure-skill)](https://github.com/cq19284/dsh-patent-disclosure-skill/releases)

[English](README.md) | 简体中文

这是一个 DeepSeek Harness（DSH）技能插件，将 handsomestWei 的
[`patent-disclosure-skill`](https://github.com/handsomestWei/patent-disclosure-skill)
（MIT 许可）打包为 DSH 可安装的 bundle。安装后技能直接进入 DSH 技能目录，
不需要再手工复制到 `~/.dsh/skills`。

插件内置的中国专利工作流包括：

- 发明专利、实用新型和外观设计交底书撰写；
- 专利点挖掘与保护型 1+N 专利布局；
- 将已有交底整理为申请文件；
- 国知局著录检索、海内外专利解读；
- 权利要求对照表、专利地图、政策简报和审查意见答复；
- 按案卷方式把交底与申请文件串成一次任务。

触发规则、所需材料和护栏以上游技能为准。技能可由模型根据对话自动调用，
中英文均可；在 DSH 中直接描述任务即可。

## 安装

本包没有 npm 运行时依赖、构建步骤或安装脚本。安装后请新开一个会话或发送
新消息，让 DSH 刷新技能目录。

### DSH Desktop

打开 **插件（Plugins）→ 添加插件（Add plugin）**，填入本仓库的 GitHub 地址，
或选择本地检出目录。Desktop 配置通常使用这个入口。

### 命令行管理的配置

```sh
# 从 GitHub 源码安装
dsh plugin --profile <profile> add github:cq19284/dsh-patent-disclosure-skill

# 本地开发时链接检出目录
dsh plugin --profile <profile> add "link:/absolute/path/to/dsh-patent-disclosure-skill"
```

卸载命令为 `dsh plugin --profile <profile> remove dsh-patent-disclosure-skill`。
不要在 profile 目录里手工执行 `pnpm add`。

## 使用

像平时一样直接提需求，例如：

- “根据这些项目材料，帮我梳理可申请专利点并写一篇发明专利交底书。”
- “把这份定稿交底整理成申请文件四件套。”
- “解读这篇专利，并指出独立权利要求的关键特征。”
- “按这些限制条件做一次专利布局分析。”

注册到 DSH 的技能名是 `patent-disclosure-skill`。上游路由表把专利布局、
申请文件、对照表、审查答复等设为“须点名”流程；需要时请明确说出流程名称。
完整触发词与前置条件以上游根目录 `SKILL.md` 为准。

## 依赖与可选工具

- **插件本身：** 本版本在 DSH `0.4.0-rc.2` 上构建并测试；技能提供者要求
  Node 20+。
- **只整理 Markdown：** 不调用内置脚本时不需要 Python 或浏览器。
- **Word、附图和检索脚本：** 通常需要 Python 3.9+、上游
  [`requirements.txt`](vendor/patent-disclosure-skill/requirements.txt) 中的
  依赖，以及本机 Chrome 或 Edge。部分流程还需要对应
  `skills/*/tools/` 目录下的额外依赖。
- 本插件**不会**自动安装 Python 包、浏览器或原生 CAD 库。脚本提示缺少依赖时，
  请按上游[安装说明](vendor/patent-disclosure-skill/INSTALL.md)和对应流程的
  tools README 处理。产物会生成在当前工作区的 `outputs/` 下。

## 限制与数据处理

- 产出是撰写辅助草稿，不构成法律意见，也不能替代具资质的专利代理师。
- 插件加载时只读取本包内文件，不发网络请求，不注册界面、工具、MCP 服务器或
  HTTP 路由。
- 上游技能会按流程要求代理运行其 Python 脚本。脚本可能读取工作区文件、写入
  `outputs/`、启动本地浏览器，或在需要时访问专利与政策网站。提供外部接口或
  敏感材料前，请先检查对应脚本。
- 出图效果、公开站点可用性和检索覆盖范围取决于所用模型、本地浏览器和外部
  网站；上游项目已说明的限制与降级方案没有在本插件中另行更改。

## 维护

更新、兼容性、测试、发布和安全策略见 [MAINTAINING.md](MAINTAINING.md)。
内置上游快照与版本凭据记录在 [UPSTREAM.json](UPSTREAM.json)，包装层变更见
[CHANGELOG.md](CHANGELOG.md)。

```sh
npm test
npm run check
npm run sync:upstream -- --dry-run
```

## 署名与许可

技能、提示词、脚本、参考文档归 handsomestWei 所有，按 MIT 许可再分发；上游
许可证保留在
[`vendor/patent-disclosure-skill/LICENSE`](vendor/patent-disclosure-skill/LICENSE)。
DSH 包装层同样使用 MIT 许可，详见 [LICENSE](LICENSE) 与 [NOTICE.md](NOTICE.md)。
本项目是社区集成，不是 DeepSeek 或上游作者的官方发布。
