# DeepSeek Harness patent disclosure skill

[![CI](https://github.com/cq19284/dsh-patent-disclosure-skill/actions/workflows/ci.yml/badge.svg)](https://github.com/cq19284/dsh-patent-disclosure-skill/actions/workflows/ci.yml)
[![GitHub release](https://img.shields.io/github/v/release/cq19284/dsh-patent-disclosure-skill)](https://github.com/cq19284/dsh-patent-disclosure-skill/releases)

English | [简体中文](README.zh.md)

A DeepSeek Harness (DSH) skill plugin that packages the MIT-licensed
[`patent-disclosure-skill`](https://github.com/handsomestWei/patent-disclosure-skill)
project by handsomestWei. Installing this package registers the skill in DSH;
there is no separate copy step into `~/.dsh/skills`.

The bundled skill covers a Chinese patent workflow:

- draft invention, utility-model and design disclosures;
- mine and prioritize patent points, including protective 1+N layouts;
- turn an existing disclosure into an application draft;
- search CNIPA bibliographic records and interpret Chinese or overseas patents;
- build claim charts, patent maps, policy briefs and office-action responses;
- assemble a docket when one task needs disclosure and application work together.

The routing rules, required inputs and guardrails come from the upstream skill.
It is model-invoked and works in Chinese or English; in DSH, describe the task
directly in chat.

## Install

The package has no npm runtime dependencies, no build step and no install
scripts. After installation, open a new session or send a new message so the
skill catalog is refreshed.

### DSH Desktop

Open **Plugins → Add plugin**, then add this repository's URL or a local
checkout directory. This is the normal route for the Desktop profile.

### CLI-managed profiles

```sh
# Install from GitHub source
dsh plugin --profile <profile> add github:cq19284/dsh-patent-disclosure-skill

# Or link a local checkout while developing
dsh plugin --profile <profile> add "link:/absolute/path/to/dsh-patent-disclosure-skill"
```

Remove it with `dsh plugin --profile <profile> remove dsh-patent-disclosure-skill`.
Do not run `pnpm add` by hand in a profile directory.

## Use

Ask for the task the way you normally would. For example:

- “根据这些项目材料，帮我梳理可申请专利点并写一篇发明专利交底书。”
- “把这份定稿交底整理成申请文件四件套。”
- “解读这篇专利，并指出独立权利要求的关键特征。”
- “按这些限制条件做一次专利布局分析。”

The registered skill is named `patent-disclosure-skill`. Some workflows are
explicit-only in the upstream routing table (for example, patent layout,
application documents, claim charts and office-action assistance); name the
workflow when you want one of those. The upstream root `SKILL.md` remains the
source of truth for triggers and prerequisites.

## Requirements and optional tools

- **Plugin:** DSH `0.4.0-rc.2` was used to build and test this release; Node 20+
  is declared for the provider runtime.
- **Markdown-only use:** no Python or browser is needed when the task does not
  invoke bundled scripts.
- **Document, drawing and search scripts:** Python 3.9+, the packages in
  [`requirements.txt`](vendor/patent-disclosure-skill/requirements.txt), and a
  local Chrome or Edge installation are typically required. Some workflows have
  extra requirements under the relevant `skills/*/tools/` directory.
- The plugin does **not** install Python packages, browsers or native CAD
  libraries. Follow the upstream
  [installation guide](vendor/patent-disclosure-skill/INSTALL.md) and each
  workflow's tool README when a script asks for them. Generated files are
  written under the current workspace's `outputs/`.

## Limitations and data handling

- Outputs are drafting assistance, not legal advice or a substitute for a
  qualified patent attorney.
- The plugin itself only reads the files bundled in this package. It makes no
  network request at load time and registers no UI, tools, MCP servers or HTTP
  routes.
- The upstream skill can ask the agent to run its Python scripts. Those scripts
  may read workspace files, write `outputs/`, launch a local browser, or access
  patent and policy sites when the workflow requires it. Review the relevant
  script before enabling an external endpoint or supplying sensitive material.
- Image generation quality, public-site availability and search coverage depend
  on the configured model, local browser and external sites. The upstream
  project documents known constraints and fallbacks; the plugin does not add
  new ones.

## Maintenance

See [MAINTAINING.md](MAINTAINING.md) for the update, compatibility, test,
release and security policy. The bundled snapshot and its provenance are
recorded in [UPSTREAM.json](UPSTREAM.json); change history for the wrapper is
in [CHANGELOG.md](CHANGELOG.md).

```sh
npm test
npm run check
npm run sync:upstream -- --dry-run
```

## Attribution and license

The skill, its prompts, scripts, references and documentation are by
handsomestWei and are redistributed under the MIT License; the upstream license
is kept in [`vendor/patent-disclosure-skill/LICENSE`](vendor/patent-disclosure-skill/LICENSE).
The DSH wrapper is MIT-licensed as described in [LICENSE](LICENSE). See
[NOTICE.md](NOTICE.md) for attribution and scope. This is a community
integration, not an official DeepSeek or upstream release.
