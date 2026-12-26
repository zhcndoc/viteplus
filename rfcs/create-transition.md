# RFC：使用 `vp create --transition` 重新应用生成器

## 状态

[PR #3704](https://github.com/voidzero-dev/vite-plus/pull/3704) 已支持按 `create.templates` 名称或路径指定本地 Bingo 生成器，并按包名指定从 npm 安装的生成器。用户指南见[重新应用生成器](../docs/guide/create.md#re-apply-a-generator)。[交付计划](#delivery-plan)列出了后续步骤。

## 摘要

为 `vp create` 添加 `--transition` 标志，在现有项目上以[过渡模式](https://create.bingo/execution/#transition-mode)运行 Bingo 生成器。这样，模板维护者就能使用创建仓库时的同一条命令，将模板变更应用到已使用该模板的仓库中。

```bash
vp create base --transition
```

此标志只接受 Bingo 生成器。它要求有 git 工作树，存在未提交的更改时会拒绝运行，运行后会显示变更，并允许你保留结果或还原。

## 动机

### 问题

[RFC：代码生成器](./code-generator.md) 选择 Bingo 的部分原因在于它有两种模式：初始化模式用于创建仓库，过渡模式用于更新仓库。`vp create` 只提供初始化模式：

- `vite:generator` 起始模板（`packages/cli/templates/generator/bin/index.ts`）硬编码了 `mode: 'setup'`，在非交互式流程中会抛出 `Directory already exists`。
- `vp create` 拒绝使用非空目标目录，仅提供删除其内容的选项（`checkProjectDirExists` 位于 `packages/cli/src/create/prompts.ts` 中）。

对于维护基于区块的模板（仓库约定、CI、Renovate、TypeScript 配置、智能体技能、编辑器设置）的团队，每次模板变更后都要向所有使用该模板的仓库重新应用模板。目前，他们会在 `vp create` 之外添加第二个运行器，例如通过 `vp run bingo` 任务直接调用 `prepareOptions` 和 `runTemplate`（[issue #3696](https://github.com/voidzero-dev/vite-plus/issues/3696)）。

### 静默推断模式

缺少 `--mode` 时，Bingo CLI 会推断模式（Bingo 的 `src/cli` 中的 `readProductionSettings`）：如果目标目录中存在 `.git` 条目，就选择过渡模式。起始模板的交互式流程调用 `runTemplateCli` 时未传入 `--mode`。从 git 根目录运行时，起始模板会直接覆盖根目录下的 `package.json`，并在同级目录写入 `src/` 和 `tsconfig.json`，且不会提示。要支持过渡模式，首先必须显式指定模式。

<a id="bingos-fork-path"></a>

### Bingo 处理复刻仓库的流程

当目标的 `package.json#repository` 与模板的 `about.repository` 指向同一个 GitHub 仓库时，Bingo CLI 会将目标视为模板的复刻仓库：删除除 `.git` 以外的所有文件（包括被忽略的文件），重新运行模板，修订 HEAD，并运行 `git push -u origin main --force`（`runModeTransition.js`、`clearTemplateFiles.js`、`createInitialCommit.js`）。Bingo 事先只检查 `git status`，因此包含 `.env.local` 等忽略文件的干净工作树也会通过检查。`vp create` 绝不能进入这一流程。

## 目标

- 只需一条命令，即可以交互或非交互方式将 Bingo 生成器重新应用于现有项目。
- 每次运行过渡模式和每次交互式运行本地 Bingo 生成器的初始化模式时都显式传入模式，以免 Bingo 自行推断为过渡模式。非交互式初始化保留原有实参，请参阅[安全性](#safety)。
- 在保留变更前显示变更内容，并支持一步还原。
- 保持所有模板类型的 `vp create` 初始化行为不变。

## 非目标

- 在模板版本之间进行三方合并。Bingo 不记录模板版本，因此过渡操作会覆盖模板输出的文件。
- 支持非 Bingo 模板（`create-vite`、内置的 `vite:*`、GitHub 模板、`@org` 模板包）的过渡操作。
- 将项目迁移到 Vite+。这由 `vp migrate` 负责。

## 命令

```
vp create [TEMPLATE] --transition [--directory <DIR>] [--allow-dirty] [--approve-builds] [--no-interactive] [-- TEMPLATE_OPTIONS]
```

| 标志 | 含义 |
| ------------------ | ------------------------------------------------------------------------------------------------ |
| `--transition` | 以 Bingo 过渡模式将 `TEMPLATE` 重新应用到现有项目。 |
| `--directory` | 相对于当前工作目录的现有包目录。必须包含 `package.json`。 |
| `--allow-dirty` | 允许在有未提交更改时运行。快照会记录这些更改，还原时仍可恢复。 |
| `--approve-builds` | 与初始化模式一样，安装完成后批准目标直接依赖中需要审批的构建脚本。 |
| `TEMPLATE_OPTIONS` | 原样传递给生成器。`--mode`、`--directory` 和 `--remote` 为保留选项。 |

未指定 `--directory` 时，目标为包含当前工作目录的包。在 monorepo 根目录中，交互模式会询问要使用哪个包，非交互模式则会失败并提示传入 `--directory`。即使工作区模式包含 `.`，选择器也只会列出一次根包。`--directory .` 选中根包。仅有工作区文件但未指定任何包，例如 `pnpm-workspace.yaml` 中只有 `allowBuilds`，并不构成 monorepo：pnpm 在单包项目中也会写入该文件。过渡操作从不创建目标，因此 `--directory` 的解析方式与 `cd` 相同，并跳过初始化模式的包名检查。目标不能是生成器包本身：`cd tools/base && vp create base --transition` 会失败，因为过渡操作更新的是生成器创建的项目。目标必须位于工作区所在的 git 仓库中，且指向它的路径上不得有符号链接：快照无法记录子模块、嵌套仓库或链接的检出目录。

过渡模式先解析目标，再解析生成器，因此已安装的生成器会从目标包开始解析。

`--transition` 与仅适用于新项目的标志冲突：`--keep-existing`、`--agent`、`--no-agent`、`--editor`、`--no-editor`、`--git`、`--no-git`、`--hooks`、`--no-hooks`、`--package-manager` 和 `--list`。

### 模板解析

`vite.config.ts` 中的 `create.templates` 记录仓库的本地生成器。从 npm 安装的生成器已记录在依赖中，因此无需添加条目。过渡模式按以下顺序查找名称：

1. `create.templates` 中的同名条目。
2. 同名的工作区包。
3. `node_modules` 中的包，从目标包和当前工作目录开始向上查找，直到工作区根目录。过渡模式会先尝试给定名称，再尝试 `vp create <name>` 用于 npm 模板的 `create-` 形式。

已安装的生成器按锁文件中的版本运行。如果名称中包含版本（`vp create @acme/base@1.2.0 --transition`），则会报错并提示先安装该版本。

其他形式：

- `vp create ./tools/base --transition` 无需配置条目，直接运行该路径下的生成器，路径相对于当前工作目录。
- 未指定名称时，交互模式会显示选择器，列出解析为本地 Bingo 生成器的条目，以及目标或根 `package.json` 依赖的 Bingo 生成器。选择器会省略 `bin` 为 TypeScript 的已安装生成器，以及条目已命名或指向的已安装生成器。非交互模式会报错并列出可选名称。
- 使用组织模板名（`@acme:base`）会报错并提示传入该条目运行的 npm 包。组织条目可能在 monorepo 内隐藏（`monorepo: true`），也可能打包在清单 tarball 中，因此需要另行设计它与已安装包之间的映射。
- 过渡模式会在独立项目和 monorepo 中读取 `create.templates`。
- `create.defaultTemplate` 指定的是新包使用的模板，因此在这里不适用。

生成器必须是依赖 `bingo` 的包。其他模板类型会在执行任何操作前报错：

```
■ Template "app" does not support --transition
● --transition re-applies a Bingo generator from the workspace, such as one from vp create vite:generator, or from an installed npm package.
● To move an existing project onto Vite+, run vp migrate.
No files changed
```

已安装的生成器需要 JavaScript `bin`。Node.js 不会剥离 `node_modules` 下的 TypeScript 类型，因此起始模板的 `bin/index.ts` 在该位置会报 `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING` 错误。过渡模式会检查 `bin` 的真实路径，在运行前停止并提示发布 JavaScript `bin`。选择器和名称列表会省略这类生成器。

如果已安装的生成器有多个 `bin` 条目，但没有一个与包同名，也会在运行前停止。对于本地模板，提示会建议添加与包同名的 `bin`。已安装包的用户无法编辑其 `package.json`，因此提示会建议改用支持 `--transition` 的依赖版本，或请包维护者提供与包同名的 `bin`。

### 为什么使用标志

- `vp create` 已经能解析模板、传递模板选项并整合输出。使用标志可以复用这一流程。
- 从语义上看，`--update` 的含义已有 `vp update`（依赖）、`vp upgrade`（CLI）和 `vp migrate`（迁移到 Vite+）涵盖。
- `vp create transition <template>` 与模板位置参数冲突，而新增顶层命令又需要为 Bingo 专属功能单独提供路由和帮助。
- “Transition” 是 Bingo 的术语，便于生成器作者找到相应的 Bingo 文档。帮助文本明确写道：“将 Bingo 生成器重新应用到现有项目”。

## 流程

1. 检查工作区是否位于 git 工作树中，且没有未提交的更改（除非指定了 `--allow-dirty`）。
2. 解析目标包。如果目标包位于其他 git 仓库中，或路径经过符号链接，则停止。
3. 优先从目标解析生成器。如果目标是生成器包本身，或已安装的生成器指定了目标的仓库（[Bingo 处理复刻仓库的流程](#bingos-fork-path)），则停止。
4. 在快照中记录文本文件的行尾符、索引、忽略路径和工作树。
5. 将当前工作目录设为目标，追加 `--mode transition --skip-requests` 并运行生成器。`VP_CREATE_INTERACTIVE` 的含义保持不变。
6. 恢复索引。如果生成器移动了 HEAD，则报错。
7. 如果生成器以非零状态码退出，则打印变更文件并还原。交互模式会先询问，默认选中还原。
8. 使用 `vp fmt` 格式化变更文件。
9. 记录第二份快照并打印与第一份快照不同的文件，列出每类变更的数量。若目标包之外的文件发生变更，则发出警告。
10. 仅限交互模式：询问是否保留更改。`Show the diff` 会使用 git 配置的分页器显示 `git diff` 的结果，然后再次询问。分页器运行期间 `vp` 会忽略 Ctrl-C，以便返回提示。
11. 如果 `package.json` 发生变更，则运行 `vp install`，然后按照初始化模式的做法处理目标直接依赖中需要审批的构建脚本。在 CI 中，由于生成器可能更改依赖，安装时会传入 `--no-frozen-lockfile`。安装失败时保留更改并以状态码 1 退出，CI 作业会在此处停止。

交互式输出：

```
$ vp create base --transition --directory packages/web
◇ Re-applying base (./tools/base) to packages/web
● Running: node /work/acme/tools/base/bin/index.ts --skip-requests --mode transition
◇ 3 files changed (1 added, 2 modified)
  M packages/web/package.json
  M packages/web/tsconfig.json
  A packages/web/.vscode/extensions.json
› Keep these changes?
  › Yes
    Show the diff
    No, restore the previous files
◇ Re-applied base to packages/web
✓ Dependencies installed in 2.1s
→ Review: git status --short && git diff
→ Undo: git stash --include-untracked
```

`--no-interactive` 打印同样的摘要，保留更改并以状态码 0 退出。在提示时取消会还原之前的文件。如果生成器没有产生变更，`vp create` 会打印 `No changes: packages/web matches base`，注明不会重新应用 `setup()` 生成的文件，并跳过安装。

如果运行前工作树是干净的，撤销提示为 `git stash --include-untracked`。使用 `--allow-dirty` 时，`git stash` 也会收起原有的未提交更改，因此提示会说明如何还原运行前的快照：先执行 `git restore --source=<tree> --worktree -- :/`，再删除新增文件。

生成器失败时可能会留下部分输出。`--no-interactive` 会还原之前的文件并以状态码 1 退出：

```
◇ Re-applying base (./tools/base) to packages/web
● Running: node /work/acme/tools/base/bin/index.ts --skip-requests --mode transition
■ The generator exited with code 1
● If the generator reports Unknown option '--mode', it predates --transition. Update it as described in https://viteplus.dev/guide/create#re-apply-a-generator
◇ 1 file changed
  A packages/web/src/partial.ts
◇ Restored the previous files in packages/web
Transition failed
```

交互模式会显示是否保留的提示，默认选中“否，还原之前的文件”。保留结果时会打印撤销提示，同样以状态码 1 退出。

生成器运行前的检查失败时以状态码 1 退出，不写入任何内容：

```
■ Cannot re-apply a template with uncommitted changes
● M src/index.ts
  ?? notes.md
● Commit or stash them, or pass --allow-dirty.
No files changed

■ web is not inside a git repository
● --transition overwrites files in place and uses git to review and restore them.
No files changed

■ A template name is required with --transition in non-interactive mode
● Generators that support --transition: base, component
● You can also pass a path: vp create ./tools/my-generator --transition
No files changed

■ Found no generator named @acme/base
● Generators that support --transition: base, component
● To run a generator from npm, install it first: vp add -D @acme/base
● Or pass its path: vp create ./path/to/generator --transition
No files changed

■ Choose the package to update with --directory
● For example: vp create <template> --transition --directory packages/web
● Pass --directory . to update the workspace root package.
No files changed

■ tools/base is the generator package
● --transition updates a project that the generator created, not the generator itself.
● Choose that project with vp create <template> --transition --directory <dir>
No files changed

■ packages/vendor is in another git repository
● --transition records and restores the files of the git repository at /work/acme. It does not update a submodule, a nested repository, or a directory behind a link.
No files changed

■ . is in the repository of @acme/template@1.0.0
● Both package.json files name the repository acme/app. Bingo's CLI then deletes every file in . except .git, ignored files included, and amends HEAD.
● --transition re-applies an installed generator only to projects from other repositories.
No files changed
```

<a id="safety"></a>

## 安全性

- **显式指定模式。** 在交互式运行本地 Bingo 生成器时，`vp create` 会追加 `--mode setup`，在过渡模式下则追加 `--mode transition`。未提供该标志时，起始模板也默认使用 `--mode setup`，这涵盖了直接运行 `node bin/index.ts` 的情况。非交互式初始化不会收到 `--mode`：此更改之前搭建的起始模板在该流程中会拒绝未知选项，而且该流程始终执行初始化。如果生成器在非交互式流程中调用 Bingo CLI，Bingo 仍然可以自行推断模式。对于本地 Bingo 生成器，初始化时拒绝在 `--` 后传入 `--mode transition` 和 `--mode=transition`，因为这样会导致起始模板绕过上述检查，直接更新现有目录。
- **干净的工作树。** 默认情况下，整个仓库的 `git status --porcelain --untracked-files=all` 输出必须为空，以便审查结果并使用 `git stash` 撤销更改。
- **快照。** 在生成器运行前后，`vp create` 通过同一份临时索引副本（`GIT_INDEX_FILE`）将工作树写入 git 树对象。第一次快照运行 `git add --all`。之后的快照对临时索引中的文件运行 `git add --update`，并添加 `git ls-files --others --exclude-standard --exclude-from=<paths ignored before the run>` 列出的新文件。运行前的忽略路径来自 `git ls-files --ignored --directory`，此命令还会列出仅包含忽略文件的目录，例如在 `.vscode/*` 和 `!.vscode/extensions.json` 规则下的 `.vscode/`。`git check-ignore` 仅在规则匹配目录本身时才保留该目录条目，因此新增的 `.vscode/extensions.json` 仍会参与比较。摘要、差异和还原操作都会比较这些树，因此能涵盖 `--allow-dirty` 下未提交的编辑。即使生成器删除了相应规则，运行前由 `.gitignore` 排除的文件仍不会参与比较，因此还原时绝不会将它删除。如果生成器将第一次快照中已有的文件加入 `.gitignore`，该文件仍会参与比较。
- **索引。** `vp create` 会在运行前保存真实索引，并在运行后将其放回原处。因此，生成器使用 `git add` 暂存的文件仍是未暂存的更改，还原也会保留原有的暂存版本。
- **单个仓库。** 目标必须位于工作区所在 git 仓库的工作树中，且路径上不得存在符号链接。子模块、嵌套仓库和链接的检出目录都会在生成器运行前报错。
- **不提交或推送。** `vp create` 运行生成器时，会将 `core.hooksPath` 设为一个临时目录，其中的 `pre-push` 钩子拒绝所有推送，并将 `status.showUntrackedFiles` 设为无效值，使 `git status` 和 `git commit` 失败。它会保留 Bingo 的 `--remote` 选项，该选项会修订 HEAD 并推送。它还会在运行前记录 HEAD。生成器仍可通过 `git update-ref` 等底层命令移动 HEAD。此时，`vp create` 会打印用于返回上一个提交的 `git reset --soft` 命令，并按运行失败的方式处理文件。保留这些文件后，撤销提示会使用 `git restore`，因为 `git stash` 会将文件与新的提交进行比较。
- **复刻仓库的处理流程。** 如果项目与模板使用同一个仓库，Bingo CLI 会在删除项目文件前运行 `git status`，并在命令失败时停止。因此，让 `git status` 失败可以阻止所有生成器继续执行复刻仓库流程，避免删除文件或标签。模板的 `about.repository` 只有在生成器内部才能获知，因此 `vp create` 还会将已安装生成器的 `package.json` 中的 `repository` 与目标的对应值进行比较。如果二者指向同一个所有者和仓库，则提前停止并给出明确错误。工作区生成器会跳过这项预检：它们的 `package.json` 通常与目标指向同一仓库。
- **中断。** 生成器运行时，`vp create` 会忽略 SIGINT，并将 SIGTERM 和 SIGHUP 转发给生成器。Ctrl-C 会通过终端同时传给两个进程，因此生成器会停止，随后 `vp create` 会按运行失败的方式处理它的文件。
- **还原。** 选择“否，还原之前的文件”、取消或生成器运行失败时，都会还原生成器更改的每个文件：先删除新增文件，再对修改和删除的文件执行 `git restore --source=<before tree> --worktree`。如果生成器将链接、文件或目录替换为另一种类型，顺序就很重要：删除时生成器创建的目录仍然存在，如果某个文件路径上的目录是链接，则会跳过该文件。`git restore` 会根据 `core.autocrlf` 和 `eol` 属性转换行尾符，因此每次运行都会先使用 `git ls-files --eol` 记录各文本文件的行尾符，还原时会恢复各文件原有的 LF 或 CRLF 行尾符。如果生成器运行后 git 命令失败，由于生成器可能已更改文件，错误信息中会给出 `git restore --source=<before tree> --worktree -- :/`。
- **覆盖。** `vp create` 不添加任何合并层。Bingo 会替换模板输出的每个文件，并删除模板在 `previously` 中列出的路径。可以使用 `git restore <path>` 保留自己版本的某个文件。

## 生成器运行后的步骤

过渡模式会重复执行整合模板输出的步骤，跳过新项目的一次性决策。

| 初始化步骤 | 过渡模式 |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 包管理器提示 | 跳过。请参阅[包管理器](#package-manager)。 |
| 目标目录提示、`checkProjectDirExists` | 改用 `--directory`、当前工作目录所属的包或包选择器，然后执行 git 检查。 |
| 智能体指令、编辑器配置 | 跳过。这些文件可能由模板管理。 |
| 注册 `create.templates` | 跳过。 |
| ESLint 和 Prettier 迁移 | 跳过。需要时运行 `vp migrate`。 |
| `rewriteMonorepoProject`、`rewriteStandaloneProject` | 首个版本中跳过。请参阅待解决的问题。 |
| 格式化 | 仅格式化变更文件，在显示摘要前执行。 |
| 安装 | 仅在 `package.json` 发生变更时执行。 |
| Git 初始化、钩子 | 跳过。 |

<a id="package-manager"></a>

### 包管理器

过渡模式将一个包管理器放入生成器的 `PATH`，并用它执行安装。按以下顺序选择首个可用项：

1. `VP_PACKAGE_MANAGER`.
2. 项目的包管理器。
3. 从 `npm_config_user_agent` 获取的启动 `vp` 的包管理器。
4. pnpm。只有这个默认选项在 pnpm 不可用时才会改用 npm。

如果 `VP_PACKAGE_MANAGER` 指定了版本，则使用该版本；其次，如果项目使用同一包管理器，则使用项目指定的版本。其他情况下使用 `latest`。由于过渡操作会保留项目的包管理器，`--package-manager` 与 `--transition` 冲突。

## 生成器约定

`vp create` 以如下方式运行过渡操作：

```
cwd: <target>
argv: node <generator bin> <TEMPLATE_OPTIONS> --skip-requests --mode transition
env: VP_CREATE_INTERACTIVE=0|1
```

生成器必须接受 `--mode`，不得提交或推送，并在成功时以状态码 0 退出。`git status` 和 `git commit` 在生成器内部会失败，`git add` 也不会更改运行后用户看到的索引。若退出码为其他值，`vp create` 会还原之前的文件。基于 Bingo 的 `runTemplateCli` 构建的可执行文件目前已接受这些标志。

### 起始模板的变更

`packages/cli/templates/generator/bin/index.ts`:

- 两种流程都接受 `--mode setup|transition`。未提供标志时使用初始化模式。
- 不通过 Bingo CLI 执行过渡操作。只从目标中读取 `EXISTING_FILES` 中的文件（`package.json`），因此不会读取 `dist/` 等大型构建输出。它会用 `prepareOptions` 推断选项，用 zod 校验，然后通过 `mode: 'transition'` 调用 `runTemplate`。缺少选项时会报错并列出名称，你可以在 `--` 后传入这些选项。

`packages/cli/templates/generator/src/template.ts`:

- `prepare()` 推断 `name` 和现有 `package.json`（可选的 `packageJson` 选项，Bingo 不会提示用户输入，也不会从命令行读取）。
- `produce()` 写入 `tsconfig.json` 和一份保留现有字段并设置 `type` 的 `package.json`。过渡操作会重新写入这两个文件。
- `setup()` 写入示例源文件。过渡操作保留项目自己的版本。

这种划分体现了模板作者应遵循的规则：将过渡操作要更新的文件放在 `produce()` 中，将项目创建后会自行更改的文件放在 `setup()` 中。若想局部更新项目也会更改的文件，请在 `prepare()` 中推断其内容，并在 `produce()` 中写入合并结果，就像起始模板对 `package.json` 的处理一样。

<a id="options-between-runs"></a>

### 多次运行之间的选项

选项来源依次为：`--` 后的实参，然后是 `prepare()` 根据磁盘文件推断的值。模板可以在 `prepare()` 中从 `vite.config.ts` 读取自己的设置。首个版本的 `vp create` 不存储生成器选项。

## 考虑过的备选方案

- **像 Bingo 一样推断模式。** `.git` 目录无法表明用户意图，测试期间推断出的过渡模式覆盖了根目录的 `package.json`。
- **基于还原的 `--dry-run`。** 运行生成器再还原会写入文件，且无法还原 git 忽略的输出。真正的试运行需要使用 Bingo 的 `produceTemplate`，它在内存中计算创建结果。这需要生成器配合，因此留到后续步骤。
- **通过 `vp dlx` 运行 npm 生成器。** 初始化时可行，但过渡操作应应用项目锁定的模板版本。过渡模式运行已安装的包，因此版本由锁文件决定，升级模板只需更新依赖。
- **要求为已安装的生成器添加 `create.templates` 条目。** `package.json` 中的依赖已经记录了项目使用的生成器，因此该条目会重复这些信息。

<a id="delivery-plan"></a>

## 交付计划

1. [PR #3704](https://github.com/voidzero-dev/vite-plus/pull/3704) 已完成：显式指定模式、起始模板支持过渡模式，以及本地生成器和从 npm 安装的生成器支持 `vp create --transition`。
2. `create.templates` 条目中的 npm 包名：初始化时通过 `vp dlx` 运行，过渡时使用已安装的包。此步骤还会修复 `docs/config/create.md`，其中介绍了 `discoverTemplate` 目前会拒绝的 npm 名称。过渡模式对组织模板名（`@acme:base`）的支持也属于这一步。
3. 对于以 monorepo 包为目标的情况，重新运行 `rewriteMonorepoProject`，前提是测试能证明第二次过渡不会报告任何变更。
4. 对于选择支持该功能的生成器，通过 `produceTemplate` 实现 `--dry-run`。
5. 共享的生成器运行器。每个生成器都要复制起始模板的 `bin/index.ts`，其中有 168 行处理参数和模式的代码，还要声明每个选项两次：分别在 `parseArgs` 表和 zod 模式中。表中遗漏的选项会导致 `Unknown option` 错误。`vite-plus` 中类似 `runGenerator(template)` 的辅助函数可以从模式推导出命令行选项，并传递 Bingo 的细化规则和配置文件，目前起始模板的过渡流程不会传递这些内容。这样一来，生成器只需更新 `vite-plus` 即可获得修复，无需再复制代码。该辅助函数会新增一个公共 API，因此需要确定其名称和位置。
6. 在起始模板中添加过渡测试：`src/template.test.ts` 调用 `produceTemplate(template, { mode: 'transition', options })` 并检查过渡操作写入了哪些文件。此测试向模板作者展示 `produce()` 与 `setup()` 的分工。
7. 面向模板作者的文档，介绍 Bingo 的 `transition()` 钩子、用于重命名和删除文件的 `previously`，以及在 `--` 后传递的选项，`vp create` 不会在多次运行之间保存这些选项。
8. 记录创建每个包时使用的生成器和选项。没有这份记录时，任意生成器都能应用到任意包，且维护者需要为每个包运行一次命令。有了记录，便可使用 `--all` 或重复指定 `--directory` 来更新某个生成器创建的所有包。记录位置（包的 `package.json` 或 `create.templates`）尚未确定。这份记录也能解答待解决的问题 2，并消除[多次运行之间的选项](#options-between-runs)中提到的限制。
9. 恢复引用。生成器仍可使用 `git update-ref` 或 `git tag -d` 等底层命令更改引用。HEAD 检查会报告 HEAD 移动的情况，并建议执行 `git reset --soft <sha>`。在运行前记录引用（`git for-each-ref`），然后还原移动和删除的引用以及 HEAD。

## 待解决的问题

1. **过渡时是否应重新执行 Vite+ 的重写操作？** 建议：测试证明该操作具有幂等性后，对 monorepo 包重新执行，以便过渡操作后保留 `catalog:` 转换。
2. **过渡操作后，`vp create` 是否应询问要不要注册尚未注册的生成器？** 建议：在后续步骤中提供交互式选项，由用户主动选择。
3. **非交互式 `--transition` 未指定名称时，是否应选择唯一注册的条目？** 建议：不应。脚本应指明模板。
