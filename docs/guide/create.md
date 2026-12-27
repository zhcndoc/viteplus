# 创建项目 {#creating-a-project}

`vp create` 可以在现有的工作区中交互式地搭建新的 Vite+ 项目、单体仓库和应用。

## 概述 {#overview}

`create` 命令是开始使用 Vite+ 的最快方式。它可以通过以下几种方式使用：

- 启动一个新的 Vite+ 单体仓库
- 创建一个新的独立应用程序或库
- 在现有项目中添加新的应用程序或库

此命令支持内置模板、社区模板以及来自 GitHub 和 GitLab 的远程模板。

## 用法 {#usage}

```bash
vp create
vp create <template>
vp create <template> -- <template-options>
```

在已有 monorepo 之外，出现包名提示时输入 `.` 可在当前目录中创建项目。直接按 Enter 键则会使用建议的名称创建子目录。

对于内置模板和随附的 `@org` 模板，输入 `.` 与传入 `--directory .` 效果相同。如果文件夹名称是有效的 npm 包名，CLI 就会使用它，否则会生成一个名称。

### 未安装全局 CLI {#without-the-global-cli}

如果尚未安装[全局 `vp`](/guide/global-cli)，Vite+ 提供了 `create-vite-plus` 软件包，可通过包管理器运行 `vp create`。

::: code-group

```bash [pnpm]
pnpm create vite-plus
```

```bash [npm]
npm create vite-plus@latest
```

```bash [Yarn]
yarn create vite-plus
```

```bash [Bun]
bun create vite-plus
```

:::

执行该命令的包管理器也会用于运行模板和安装新项目。`--package-manager`、已有工作区或模板都可能选用其他包管理器。参见[包管理器选择](#package-manager-selection)。

参数会原样转发给 `vp create`，因此第一个参数是模板，而非目标目录：

```bash
pnpm create vite-plus vite:application --directory my-app
```

如果使用 npm，传给 `vp create` 的选项前需要加上 `--`，例如 `npm create vite-plus@latest -- vite:application --directory my-app`。

创建项目后，通过包管理器运行 `vp`，例如 `pnpm exec vp run`。

## 内置模板 {#built-in-templates}

Vite+ 提供以下内置模板：

- `vite:monorepo` 创建一个新的单体仓库
- `vite:application` 使用 `create-vite` 创建新应用，提供 React、Vue 和 Svelte 等框架的模板
- `vite:library` 创建使用 [`vp pack`](/guide/pack) 构建的新 TypeScript 包，不会配置 UI 框架。
- `vite:generator` 创建一个新的代码生成器（仅限单体仓库，参见 [代码生成器](#code-generators)）。

## 模板来源 {#template-sources}

`vp create` 不仅限于内置模板。

- 使用简写模板，如 `vite`、`@tanstack/start`、`svelte`、`next-app`、`nuxt`、`react-router` 和 `vue`
- 使用完整包名，如 `create-vite` 或 `create-next-app`
- 使用在 [`create.templates`](#code-generators) 中声明的本地单体仓库模板（例如内部组件或服务生成器）
- 使用来自 GitHub（`github:user/repo`）或 GitLab（`gitlab:group/repo`）的远程模板

GitLab 模板必须来自 `gitlab.com` 上的公开仓库。

运行 `vp create --list` 可查看 Vite+ 识别的内置模板和常用简写模板。

第三方模板运行后，`vp create` 会将生成的项目迁移到 Vite+。如果独立项目已经依赖 `vite-plus`，`vp create` 会跳过迁移并保留模板选择的工具。

模板和生成器可以检查 [`VP_USER_AGENT`](/guide/global-cli#vp-user-agent)，避免重复显示设置提示。直接调用 `vp dlx` 或使用没有命令字段的旧版本时，该检查返回 `false`。

```js
const fromCreate = process.env.VP_USER_AGENT?.split(' ').includes('command/create') ?? false;
```

::: tip 不使用 SvelteKit 的 Svelte 项目
`svelte` 简写会运行 `sv create`，创建 SvelteKit 项目。要在不使用 SvelteKit 的情况下使用 Svelte，请运行 `vp create vite -- --template svelte-ts`。
:::

::: tip 没有合适的模板时
如果 `vp create` 没有提供合适的模板，请使用框架或工具自带的初始化程序创建项目，然后按照 [`vp migrate` 指南](/guide/migrate)将生成的项目迁移到 Vite+。
:::

### Node.js version for npm templates

npm 模板可以在其 `package.json` 的 `engines.node` 中声明支持的 Node.js 版本。如果通过 `vp env default` 设置的全局默认版本超出此范围，`vp create` 就会使用范围内的版本运行模板。它优先使用已安装的版本，其次是最新的 LTS，必要时会下载缺少的版本。全局默认版本保持不变。如果未设置默认版本，同样的规则也适用于最新的 LTS。如果没有可用的匹配版本，模板会使用你的默认版本运行。对于未指定版本的模板，npm 此时可以选择支持该版本的较旧发行版。模板未指定版本、指定了标签或确切版本时，`vp create` 会读取版本范围，但对 `void@1` 这样的版本范围不会读取。如果包管理器因最短发布时间限制等原因运行较旧的发行版，`vp create` 会使用该发行版的范围。

模板执行完成后，由新项目决定版本。如果项目文件未声明版本，摘要会建议运行一条 [`vp env pin`](/guide/env#manage) 命令，因为否则项目中的 `vp` 命令会使用全局默认版本。运行 `vp env off npm` 后，如果系统中没有 npm，模板声明的 npm 版本可能只有全局默认版本附带的 npm 才能满足。这时 `vp create` 会使用全局默认版本安装和格式化项目，不建议固定版本。

如果通过 `vp env use` 或 `VP_NODE_VERSION` 选择了版本，或当前目录声明了版本，`vp create` 会用该版本运行模板。默认值为 [`system`](/guide/env#system-node-js-as-the-default) 时，会使用系统上的 Node.js 运行模板。在已有的 monorepo 中，则使用该 monorepo 的版本。

## 包管理器选择 {#package-manager-selection}

`vp create` 会先选择一个包管理器运行模板，再选择一个包管理器安装新项目。

运行模板时，按以下优先级选择：

1. 环境变量 `VP_PACKAGE_MANAGER`
2. 现有 monorepo 的包管理器
3. `--package-manager`
4. 当前目录中项目所用的包管理器
5. 执行命令的包管理器，例如 `npm create vite-plus@latest` 使用的 npm
6. 你在提示中选择的包管理器。非交互式运行时使用 pnpm，若 pnpm 不可用，则使用 npm。

在已有 monorepo 之外设置并安装项目时，按以下优先级选择：

1. 环境变量 `VP_PACKAGE_MANAGER`
2. 模板 `package.json` 中的 `packageManager` 或 `devEngines.packageManager` 字段。该字段的优先级也高于 `--package-manager` 和运行命令的包管理器。
3. 模板的锁文件，仅在非交互式运行且包管理器仅由默认规则选定时使用。`pnpm-workspace.yaml` 等设置文件不能用于选择包管理器。
4. 运行模板的包管理器

如果没有全局 `vp`，Vite+ 不会下载包管理器。此时，模板选择的包管理器必须位于 `PATH` 上，否则 `vp create` 会报错并停止。

## 选项 {#options}

- `--directory <dir>` 将生成的项目写入指定的目标目录。只有内置模板和随附的 `@org` 模板支持该选项。与 `--transition` 配合使用时，它指定要更新的现有包，路径相对于当前目录。
- `--keep-existing` 在已有文件的目录中生成项目，不替换任何现有文件。参见[已有目录](#existing-directories)。
- `--agent <name>` 在生成项目时创建代理指令文件。使用 `agents` 生成 `AGENTS.md`，也可使用 `claude`、`gemini`、`copilot`、`cursor` 或 `jetbrains`。多个名称用逗号分隔。
- `--no-agent` 跳过代理指令设置
- `--editor <name>` 为 `vscode`、`zed` 或 `jetbrains` 写入编辑器配置文件
- `--no-editor` 跳过编辑器配置设置
- `--git` 初始化 Git 仓库
- `--no-git` 跳过 Git 仓库初始化
- `--package-manager <name>` 使用指定的包管理器（`pnpm`、`npm`、`yarn` 或 `bun`）。在已有 monorepo 之外，由模板声明的包管理器安装项目。参见[包管理器选择](#package-manager-selection)。
- `--approve-builds` 自动批准并运行受限制的依赖构建脚本，不进行提示
- `--no-interactive` 在无提示的情况下运行
- `--verbose` 显示详细的脚手架创建输出
- `--list` 输出可用的内置模板和热门模板
- `--hooks` 启用提交前钩子设置（调度器 + `.vite-hooks` + `staged` 配置）
- `--no-hooks` 跳过钩子设置
- `--transition` 将工作区或 `node_modules` 中的 Bingo 生成器重新应用到现有项目。参见[重新应用生成器](#re-apply-a-generator)。
- `--allow-dirty` 允许 `--transition` 在有未提交更改的情况下运行

::: info
向现有 monorepo 添加软件包时，不能使用 `--git` 和 `--no-git`。
:::

在现有 Git 仓库根目录下创建新项目（例如 monorepo 中的软件包），会保留该仓库的 Git 钩子。`vp create` 会在此处跳过钩子设置，并将模板中的 `"prepare": "vp config"` 脚本改为 `vp config --no-hooks`；monorepo 模板内的工作区包也会应用此更改。在仓库根目录，如果已有生效的钩子，`--no-hooks` 会进行相同的更改。可在仓库根目录设置钩子，或传入 `--git` 并省略 `--keep-existing`，为独立项目创建自己的仓库。

创建完成后，使用 `vp hooks status`、`vp hooks disable` 和 `vp hooks enable` 管理调度器。请参见[提交钩子](/guide/commit-hooks)。

### Dependency build scripts

出于安全考虑，pnpm、bun、yarn（Berry）和 npm（v12+）在你批准之前不会运行依赖的构建脚本（`install` / `postinstall`，例如 `better-sqlite3` 等原生构建）。当模板直接添加此类依赖时，`vp create` 会在安装后显示这些依赖，而不是让项目处于构建不完整的状态：

- 交互式：系统会询问你要批准并构建哪些依赖（默认不会选中任何项）。
- 非交互式：会显示一条说明，列出这些依赖并提示使用 `vp pm approve-builds`。
- `--approve-builds`：自动批准并执行这些构建，让非交互式运行（CI）也能生成可以直接使用的项目。使用 pnpm 10 时，请运行 `vp pm approve-builds` 手动选择构建，因为按包自动批准构建需要 pnpm 11 或更高版本。

批准信息按各包管理器要求的方式记录，分别为 pnpm 的 `allowBuilds`、bun 的 `trustedDependencies`、npm 的 `allowScripts` 或 yarn 的 `dependenciesMeta.<pkg>.built`（位于工作区根清单中）。npm 11 及更早版本在安装时直接运行构建脚本，因此无须批准。

传递依赖的构建脚本（例如 Vite 引入的 `esbuild`）遵循包管理器的默认行为。当第三方模板的应用加入 pnpm monorepo，`vp create` 移除其独立的 `pnpm-workspace.yaml` 时，也会列出在该文件或应用的 `pnpm.onlyBuiltDependencies` 列表中已批准但尚未执行的构建。

### 已有目录 {#existing-directories}

如果目标目录中有 `.git` 以外的内容，`vp create` 会拒绝使用该目录。对于已有 monorepo 之外的内置模板和随附的 `@org` 模板，`.DS_Store`、`Thumbs.db` 和 `desktop.ini` 等操作系统文件不计在内。要将 Vite+ 项目添加到现有仓库（例如需要构建前端的 Python 项目），请传入 `--keep-existing` 或在提示中选择 **Keep existing files and continue**（保留现有文件并继续）：

```bash
vp create vite:application --directory . --keep-existing
```

`vp create` 在临时目录中生成并配置模板，然后将结果复制到目标目录：

- 已有文件保持不变。如果模板中存在相同路径的文件，`vp create` 会保留你的文件，并列出跳过的模板文件。
- 编辑器配置遵循相同规则。已有的 `.vscode/settings.json` 会保留原内容和忽略规则，`vp create` 只添加缺少的编辑器文件。即使 `.gitignore` 排除了 `.vscode/`，Git 也能跟踪 `vp create` 新增的 VS Code 文件。
- 已有的 Vite 配置会继续生效，无论文件扩展名是什么。如果存在 `vite.config.*`，`vp create` 会将模板配置保存在 Vite 不会加载的文件名下，例如 `vite.config.template.ts`。可以把需要的 `lint`、`fmt`、`run` 等设置复制到自己的配置，再删除该文件。`vp create` 添加的 `tsconfig` 文件、`package.json` 脚本和导入语句会引用你自己的配置。monorepo 模板中的每个软件包目录都遵循相同规则。
- `vp create` 会将模板中缺少的模式追加到已有的 `.gitignore` 中，如果不存在该文件，则复制模板的 `.gitignore`。使用 `--keep-existing` 时，针对 `.env.example` 和 VS Code 设置的默认例外规则不会使子目录中原来被忽略的文件暴露出来。例如，Git 可以跟踪项目根目录中新建的 `.env.example`，同时继续忽略已有的 `api/.env.example`。
- `vp fmt` 只处理 `vp create` 新增的文件。
- 在已有的 Git 仓库中，`vp create` 不会初始化新仓库。选择 Git 设置时，仍会为 `node_modules` 和 `.env` 文件添加默认忽略规则。非交互模式下，只有带 `--hooks` 才会设置 pre-commit 钩子，因为 Vite+ 钩子会接替 `.git/hooks` 中的钩子。项目根目录已有 Vite 配置时，`vp create` 会跳过添加 `staged` 块的钩子设置。未设置钩子时，`vp create` 会将模板中的 `"prepare": "vp config"` 脚本改为 `vp config --no-hooks`，这样首次及后续安装依赖时都不会更改钩子。

已经有 `package.json`、锁文件或 `pnpm-workspace.yaml` 的目录属于现有 JavaScript 项目，请改为在其中运行 [`vp migrate`](/guide/migrate)。`--keep-existing` 支持在现有 monorepo 之外使用内置模板和随附的 `@org` 模板，但不包括根包或工作区包依赖 ESLint、Prettier 或 tsup 的模板。

## Template Options

请将 `vp create` 的选项放在 `--` 之前，所选模板的选项放在其后。例如，`--template` 属于 `create-vite`，不属于 `vp create`。省略分隔符会导致 `unexpected argument '--template'` 错误。

```bash
vp create vite -- --template react-ts
```

使用 `npm create` 时，第一个 `--` 将参数传给 `vp create`，第二个将 `--template react-ts` 传给 `create-vite`：

```bash
npm create vite-plus@latest -- vite -- --template react-ts
```

## 示例 {#examples}

```bash
# Interactive mode
vp create

# Create a Vite+ monorepo, application, library, or generator
vp create vite:monorepo
vp create vite:application
vp create vite:library
vp create vite:generator

# Use shorthand community templates
vp create vite
vp create @tanstack/start
vp create svelte

# Use full package names
vp create create-vite
vp create create-next-app

# Use remote templates
vp create github:user/repo
vp create https://github.com/user/template-repo
vp create gitlab:group/repo
vp create https://gitlab.com/group/subgroup/repo
```

## 代码生成器 {#code-generators}

单体仓库通常需要搭建它们自己的构建模块：UI 组件、服务，或遵循团队约定的内部包。Vite+ 通过由 [Bingo](https://www.create.bingo/) 模板驱动的生成器包来支持这一点。

### 搭建生成器 {#scaffold-a-generator}

在 Vite+ 单体仓库中运行：

```bash
vp create vite:generator
```

这需要一个单体仓库工作区。如果你还没有，请先使用 `vp create vite:monorepo` 创建一个。

脚手架生成器包包含：

- `src/template.ts` 通过 `bingo` 中的 `createTemplate` 定义模板，包括使用 [Zod](https://zod.dev/) 构建的选项模式以及返回待生成文件的函数
- `bin/index.ts` 是 CLI 入口。交互式运行时调用 Bingo 的 `runTemplateCli`，使用 `vp create --no-interactive` 和 `--transition` 时则调用 Bingo 的 `runTemplate` API

如果单体仓库中存在名为 `generators` 或 `tools` 的父目录，新包默认会放在其中。

### 注册 {#registration}

本地生成器在单体仓库的 `vite.config.ts` 中的 [`create.templates`](/config/create#create-templates) 里声明。这是唯一的事实来源：只有已注册的模板才会出现在 `vp create` 选择器中。

`vp create vite:generator` 会为你注册生成器，在根目录 `vite.config.ts` 的 `create.templates` 中添加一项。

例如，在 `generators/my-generator` 中创建的名为 `my-generator` 的生成器会按以下方式注册：

```ts
import { defineConfig } from 'vite-plus';

export default defineConfig({
  create: {
    templates: [
      {
        name: 'my-generator',
        description: 'A starter for creating a Vite+ code generator.',
        template: './generators/my-generator',
      },
    ],
  },
});
```

重复运行是幂等的（不会出现重复条目），现有的 `create.defaultTemplate` 会被保留。你也可以手动添加条目，例如注册一个不是这样脚手架生成出来的模板。`template` 值可以是生成器工作区的包名，也可以是指向它的相对 `./path`。

### Run a generator

在单体仓库中运行 `vp create` 并从模板列表中选择生成器，或者直接传入它的 `name` 条目：

```bash
# 交互模式会在内置模板旁列出已注册的本地模板
vp create

# 通过名称运行已注册模板
vp create component

# 在 -- 后向生成器传递选项
vp create component -- --name @your-org/button
```

当生成器依赖 `bingo` 时，`vp create` 会追加 `--skip-requests`，以跳过 Bingo 的对外网络请求（例如 GitHub API 调用）。交互式运行还会传入 `--mode setup`，因为否则 Bingo 的 CLI 会在包含 `.git` 的目录中选择过渡模式。`vp create` 拒绝在 `--` 之后使用 `--mode transition`。要更新已有项目，请使用 [`--transition`](#re-apply-a-generator)。

生成器运行后，创建的包会经过常规的单体仓库集成流程：工作区注册、依赖安装和格式化。

### 自定义生成器 {#customize-a-generator}

编辑 `src/template.ts` 以定义选项和要生成的文件：

```ts
import { createTemplate } from 'bingo';
import { z } from 'zod';

const packageJsonSchema = z.looseObject({ name: z.string().optional() });

// Bingo reads a file as a string, or as a tuple of its contents and options.
function readPackageJson(file: unknown) {
  const contents: unknown = Array.isArray(file) ? file[0] : file;
  if (typeof contents !== 'string') {
    return undefined;
  }
  try {
    const result = packageJsonSchema.safeParse(JSON.parse(contents));
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}

export default createTemplate({
  options: {
    name: z.string().describe('Package name'),
    packageJson: packageJsonSchema.optional().describe('Existing package.json'),
  },
  prepare({ files }) {
    const packageJson = readPackageJson(files?.['package.json']);
    return { name: packageJson?.name, packageJson };
  },
  async produce({ options }) {
    return {
      files: {
        'package.json': JSON.stringify(
          { name: options.name, version: '0.0.0', ...options.packageJson, type: 'module' },
          null,
          2,
        ),
        'tsconfig.json': JSON.stringify({ compilerOptions: { strict: true } }, null, 2),
      },
    };
  },
  async setup({ options }) {
    return {
      files: {
        src: {
          'index.ts': `export const name = '${options.name}';\n`,
        },
      },
    };
  },
});
```

- `options` 使用 Zod 模式定义生成器的提示和选项。对于 `packageJson` 等未设置默认值的可选项，Bingo 不会提示输入。
- `produce()` 返回由模板管理的[文件](https://www.create.bingo/build/concepts/creations#files)，还可返回生成后要运行的[脚本](https://www.create.bingo/build/concepts/creations#scripts)以及向用户打印的[建议](https://www.create.bingo/build/concepts/creations#suggestions)。每次运行都会写入这些文件。
- [`setup()`](https://www.create.bingo/build/apis/create-template#setup) 返回新项目的初始文件，例如源文件。只有新项目会获得这些文件。
- [`prepare()`](https://www.create.bingo/build/apis/create-template#prepare) 在使用 `--transition` 时从现有项目推断选项值。此处它会读取 `package.json`，以便 `produce()` 保留项目自己的字段，只设置 `type`。对于模板和项目都会修改的文件，请使用相同的方式。`bin/index.ts` 只会为 `prepare()` 读取 `EXISTING_FILES` 中列出的文件，因此请将 `prepare()` 读取的每个文件都添加到该列表中。

完整模板 API 请参见 [Bingo 文档](https://www.create.bingo/)。

### 重新应用生成器 {#re-apply-a-generator}

更改生成器后，使用 `--transition` 将它重新应用到使用该生成器的项目中。生成器会针对现有文件以 Bingo 的[过渡模式](https://www.create.bingo/execution/#transition-mode)运行：

```bash
# Re-apply a registered generator to the package in the current directory
vp create component --transition

# Re-apply it to another package
vp create component --transition --directory packages/button

# Re-apply it to the workspace root package, from the root
vp create component --transition --directory .

# Run a generator by its path instead of its create.templates name
vp create ./tools/component --transition

# Re-apply a generator that the project installs from npm
vp create @your-org/generator --transition
```

`vp create` 按以下顺序查找模板名称：

1. `create.templates` 中的条目。
2. 工作区中的包。
3. `node_modules` 中的包，从目标包和当前目录向上查找到工作区根目录。`vp create` 先尝试原名称，再尝试带 `create-` 前缀的形式。

已安装的生成器按锁文件中的版本运行。要推广新模板版本，请先更新依赖，再重新应用生成器。

`vp create` 按以下规则选择要更新的包：

- `--directory` 指定相对于当前目录的已有包目录。
- 未指定 `--directory` 时，使用包含当前目录的包。
- 在 monorepo 根目录中，交互模式会提示选择包，非交互模式要求指定 `--directory`。传入 `--directory .` 可更新根包。只含 `allowBuilds` 等设置的 `pnpm-workspace.yaml` 不会使项目成为 monorepo。
- 目标不能是生成器包本身。
- 目标必须位于工作区的 Git 仓库中。子模块、嵌套仓库或通过符号链接访问的目录不能作为目标。

`--transition` 使用 Git 审查和还原更改，因此项目必须位于没有未提交更改的 Git 仓库中。随后 `vp create` 会：

1. 在包目录中使用 `--mode transition` 运行生成器。
2. 格式化发生变化的文件。
3. 列出已更改的文件及新增、修改和删除的文件数量，并对目标包之外的文件更改发出警告。此时生成器已经写入文件。在交互模式下，`vp create` 会询问是保留更改、查看差异还是还原原文件。差异会通过 Git 配置指定的分页器（例如 `core.pager` 或 `GIT_PAGER`）打开，退出分页器后会再次显示提示。取消提示即可还原原文件。使用 `--no-interactive` 时，会直接保留更改，不显示提示。
4. 如果 `package.json` 有变化，就安装依赖。对于目标包的直接依赖中需要批准的构建脚本，会显示与[新项目](#dependency-build-scripts)相同的提示和指引，可用 `--approve-builds` 批准。安装失败时，`vp create` 会保留更改并以状态码 1 退出。

当生成器因错误退出或被 Ctrl-C 中断时，`vp create` 会还原原文件。交互模式会先询问，让你有机会保留部分结果进行检查。如果生成器移动了 HEAD（例如通过 `git update-ref`），也会执行相同的还原，`vp create` 还会打印将 HEAD 移回原位的 `git reset --soft` 命令。

生成器会覆盖 `produce()` 返回的每个文件，而仅由 `setup()` 返回的文件保持不变。摘要、差异和还原操作都排除运行前已存在的被忽略文件，以及在运行前后都匹配忽略规则的新文件。如果生成器创建文件并添加忽略该文件的规则，`vp create` 会在摘要中列出该文件的路径，并在还原时移除它。文件内容不会存入 Git，也不会显示在差异中。

`vp create` 会在生成器运行后还原 Git 索引，因此生成器暂存的文件仍会作为未暂存的更改保留。请用 `git status` 和 `git diff` 检查结果。若要撤销已保留的过渡更改，在仓库原先没有未提交更改时，`vp create` 会建议执行 `git stash --include-untracked`。使用 `--allow-dirty` 时，则会建议用 `git restore` 从运行前的文件还原。这两条命令都不会移除新近被忽略的文件，请单独删除它们。如果生成器未产生任何更改，`vp create` 会报告该包没有变化。

如果没有指定模板名，交互模式会显示选择器，列出 `create.templates` 中的 Bingo 生成器以及目标包或根目录 `package.json` 依赖的生成器。在 monorepo 根目录中，它会先询问选择哪个包，以便从该包解析已安装的生成器。请将 `prepare()` 无法推断的选项放在 `--` 后面。传入 `--allow-dirty` 即可在存在未提交更改时运行。`vp create` 会在运行前记录这些更改，以便在选择还原时将其恢复。

如果项目 `package.json` 中的仓库与模板 `about.repository` 指定的仓库相同，Bingo 的 CLI 会将项目视为从模板新建的副本。随后它会删除 `.git` 以外的所有文件（包括被忽略的文件），删除本地标签，并修订 HEAD。`vp create` 运行生成器时会设置 Git，使 `git status` 和 `git commit` 失败，从而让 Bingo 在删除任何文件之前停止，并阻止生成器提交。如果已安装生成器的 `package.json` 与目标包指定了相同的 `repository`，`vp create` 也会拒绝运行该生成器。

#### 更新旧生成器 {#update-an-older-generator}

在引入 `--transition` 之前生成的生成器不支持此选项：

- 使用 `--no-interactive` 时，它们会报 `Unknown option '--mode'` 错误。
- 在交互模式下，它们会将 `--mode transition` 传给 Bingo 的 CLI。随后 Bingo 会用 `produce()` 返回的所有文件覆盖项目，包括源文件。

重新应用生成器前请先更新它：

1. 通过 `vp create vite:generator` 创建一个新生成器，然后将其 `bin/index.ts` 复制到旧生成器中。
2. 将你在旧 `bin/index.ts` 的 `parseArgs` 中添加的选项复制到新文件的 `templateOptions` 中。
3. 将源文件等项目创建后会修改的文件从 `produce()` 移到 `setup()` 中。
4. 添加 `prepare()`，从已有文件推断选项。将它读取的每个文件都添加到 `bin/index.ts` 的 `EXISTING_FILES` 中。

生成器通过 `node` 运行，而它只会在 `node_modules` 之外的文件中移除 TypeScript 类型。请将生成器保留在工作区中，或将发布的生成器的 `bin` 入口编译为 JavaScript，例如使用 `vp pack bin/index.ts`。如果已安装生成器的 `bin` 是 TypeScript 文件，`vp create` 会报错并停止，也不会在选择器中列出这类生成器。

如果已安装的生成器有多个 `bin` 条目且没有一个与包同名，`vp create` 也会停止，因为它无法判断哪个条目会运行生成器。请将依赖更新到支持 `--transition` 的版本。通过 `vp create vite:generator` 创建的生成器只有一个 `bin`。

## 组织模板 {#organization-templates}

组织可以通过发布一个 `@org/create` 包，在单个 npm scope 下提供一组精选模板；该包的 `package.json` 中包含 `createConfig.templates` 清单。发布后，`vp create @org` 会打开一个交互式选择器，让你从这些模板中挑选。

### 从组织中选择 {#pick-from-an-org}

```bash
# 打开一个针对 @your-org/create 清单的交互式选择器
vp create @your-org

# 直接运行某个清单条目
vp create @your-org:web

# 锁定到确切版本或 dist-tag
vp create @your-org@1.2.3
vp create @your-org:web@next

# 将该组织设为仓库默认值（见 create.defaultTemplate 配置）
vp create
```

在内部，`vp create @org` 会映射到 `@org/create`（现有的 npm `create-*` 约定）。如果该包没有 `createConfig.templates` 字段，Vite+ 会回退为按常规方式运行该包——因此对于已经发布 `@org/create` 的组织来说，采用清单机制是零风险的。

私有注册表可自动工作：Vite+ 会读取项目根目录和 `~/` 下的 `.npmrc` 文件，遵循 `@your-org:registry=...` 的 scope 映射以及 `//host/:_authToken=...` 凭据。

### 编写 `@org/create` {#authoring-orgcreate}

常见有两种布局。请选择最符合该组织模板数量和发布节奏的一种。

**打包式（推荐大多数组织使用）。** 所有模板都作为 `@org/create` 本身的子目录存在。清单条目使用相对 `./path` 值。一个仓库、一次发布、一套版本管理方式——这与 `create-vite` 和 `create-next-app` 使用的是同一种模式。

```
@your-org/create/
├── package.json              # "createConfig": { "templates": [{ "template": "./templates/web" }, ...] }
├── templates/
│   ├── web/
│   │   ├── package.json
│   │   └── src/...
│   └── library/...
└── README.md
```

**仅使用清单。** 如果组织已经发布了独立的 `@org/template-*` 包（或将模板托管在 GitHub 或 GitLab 上），`@org/create` 就只负责提供简明的索引。

```
@your-org/create/
├── package.json              # "createConfig": { "templates": [{ "template": "@your-org/template-web" }, ...] }
└── README.md
```

这两种布局可以混用——清单可以把大多数条目指向外部包，同时保留少数作为打包在内的子目录。

可选地，你也可以提供一个 `bin` 脚本，这样 `npm create @org`（旧路径）对非 Vite+ 用户仍然可用。`vp create @org` 会直接读取清单，而不会运行 `bin`。

### 清单 schema {#manifest-schema}

清单位于 `@org/create` 的 `package.json` 中的 `createConfig.templates`：

```json
{
  "name": "@your-org/create",
  "version": "1.0.0",
  "createConfig": {
    "templates": [
      {
        "name": "monorepo",
        "description": "单体仓库",
        "template": "@your-org/template-monorepo",
        "monorepo": true
      },
      {
        "name": "web",
        "description": "Web 应用模板（Vite + React）",
        "template": "@your-org/template-web"
      },
      {
        "name": "demo",
        "description": "内置演示模板",
        "template": "./templates/demo"
      }
    ]
  }
}
```

每个条目都支持：

| 字段          | 必需 | 说明                                                                                                                                                                                                                                      |
| ------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`        | 是   | kebab-case 标识符。由 `vp create @org:<name>` 用于直接选择。数组内必须唯一。                                                                                                                              |
| `description` | 是   | 在选择器中显示的一行描述。                                                                                                                                                                                                  |
| `template` | 是 | npm 说明符（`@org/template-foo`，可选指定 `@version`）、GitHub 或 GitLab 仓库、内置的 `vite:*` 模板、本地工作区包名，或相对于 `@org/create` 根目录解析的相对路径（`./templates/foo`）。 |
| `monorepo`    | 否   | 若为 `true`，表示此条目是一个创建单体仓库的模板。在现有单体仓库中运行 `vp create` 时会从选择器中隐藏，行为与内置的 `vite:monorepo` 过滤器一致。                                                      |

无效的清单会直接报错，而不会静默回退——已发布清单的维护者应该能看到出错的字段，例如：`@your-org/create: createConfig.templates[2].template must be a non-empty string`。

### 打包式子目录模板 {#bundled-subdirectory-templates}

相对 `./...` 路径会相对于外层 `@org/create` 包根目录解析——**不是**用户的 cwd。引用的目录会按原样复制到目标项目中（不进行模板引擎处理）；唯一的例外是少量以下划线开头的脚手架文件（`_gitignore`、`_npmrc`、`_yarnrc.yml`）会重命名为对应的点文件。超出包根目录的路径会被拒绝。

### 将该组织设为仓库默认值 {#make-the-org-the-default-in-a-repo}

将以下内容提交到项目根目录的 `vite.config.ts` 中：

```ts
import { defineConfig } from 'vite-plus';

export default defineConfig({
  create: { defaultTemplate: '@your-org' },
});
```

现在，`vp create`（不带参数）会直接进入 `@your-org` 选择器。详情请参见 [`create.defaultTemplate`](/config/create)。

选择器始终会在末尾附加一个 **Vite+ 内置模板** 条目，因此 `vite:monorepo` / `vite:application` / `vite:library` / `vite:generator` 仍然可以从选择器中访问——选中它会进入标准的内置流程。对于脚本和 CI，显式指定符（`vp create vite:library`）会绕过已配置的默认值。

### 非交互式检查 {#non-interactive-inspection}

`vp create @org --no-interactive` 会打印清单表并以 1 退出：

```
运行 `vp create @your-org` 的非交互模式时，需要提供模板名称。

@your-org/create 中可用的模板：

  NAME     DESCRIPTION                          TEMPLATE
  web      Web 应用模板（Vite + React）           @your-org/template-web
  library  TypeScript 库模板                      @your-org/template-library
  demo     内置演示模板                          ./templates/demo

示例：
  # 从该组织中搭建一个指定模板
  vp create @your-org:web --no-interactive

  # 或使用 Vite+ 内置模板
  vp create vite:application --no-interactive
```

### 发布清单 {#publishing-checklist}

1. 如果还没有，就创建 `@org/create`（带 scope 的 npm 包）。
2. 在 `package.json` 中添加一个 `createConfig.templates` 数组。（将模板打包到 `./templates/...` 下，或指向外部包。）
3. （可选）提供一个 `bin` 启动器，以兼容 `npm create @org`。
4. 发布。
5. 验证：`vp create @org --no-interactive` 会打印清单表；`vp create @org` 会打开选择器。
6. （可选）在你的内部模板仓库中提交 `create: { defaultTemplate: '@org' }`。
