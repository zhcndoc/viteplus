<script setup lang="ts">
import { migrationPrompt, upgradePrompt } from '../.vitepress/theme/data/site-migration-prompts.ts';
</script>

# 迁移到 Vite+ {#migrate-to-vite}

`vp migrate` 帮助将现有项目迁移到 Vite+。

## 概述 {#overview}

此命令是将独立的 Vite、Vitest、Oxlint、Oxfmt、ESLint、Prettier、tsdown、tsup、tsx、oxnode 和 ts-node 设置整合到 Vite+ 的起点。

当您想将一个现有项目迁移到 Vite+ 默认配置，而不是手动连接每个工具时，请使用此命令。

## 手动迁移清单 {#manual-migration-checklist}

在将 `vite-plus` 添加到 `package.json` 之前，请运行 `vp migrate`（未全局安装 `vp` 时运行 `npx --package=vite-plus vp migrate`，参见[用法](#usage)）。否则默认会进入[仅升级模式](./migrate-rules.md#upgrade-vs-full-setup)（跳过设置及独立 Oxlint 和 Oxfmt 配置的合并）。要执行完整设置，请传入 `--full`。

如果不使用 `vp migrate` 迁移，请逐项完成以下操作。[迁移规则](./migrate-rules.md)详细介绍了各个步骤。

1. **依赖：** 将 `vite-plus` 添加到 `devDependencies`，保留 `typescript`，并移除被替代的独立工具（`eslint`、`@eslint/js`、`typescript-eslint`、`eslint-config-prettier`、`prettier`、`oxlint`、`oxfmt`、`tsdown`、`tsup`、`tsx`、`oxnode`、`ts-node`、`husky`、`lint-staged` 和 `vitest`）。移除 `vitest` 前请先检查第 2 步中的导入。如果仍有文件导入 `oxlint` 或 `oxfmt`，例如在 `oxlint.config.ts` 中使用 `defineConfig`，请保留相应依赖。对于 Husky / lint-staged，请等新钩子验证通过后再移除钩子工具和配置，参见 [Git 钩子工具](#git-hook-tools)。
2. **导入。** 除了配置，还要检查源文件。
   - **测试和初始化文件。** 即使使用 Vitest 5，也要将所有测试和初始化文件中的 `from 'vitest'` 改为 `from 'vite-plus/test'`。被提升的 `vitest` 副本可能让 `vp test` 在依赖未声明的情况下也能通过。使用 `vite-plus/prefer-vite-plus-imports`（第 4 步）查找遗漏的导入。
   - **配置和构建文件。** 将 `defineConfig` 的导入来源改为 `vite-plus`，替代 `vite` 或 `vitest/config`。将 `tsdown` 导入改为 `vite-plus/pack`。
   - **Vitest 子路径。** 使用 `vite-plus/test/node` 替代 `vitest/reporters` 和 `vitest/coverage`，使用 `vite-plus/test/runtime` 替代 `vitest/environments` 和 `vitest/snapshot`，使用 `vite-plus/test/mocker` 替代 `vitest/mocker`。完整列表参见 [Vitest 入口](./vitest-v5.md#entry-points-and-packages)。
   - **直接依赖。** 检查[保留的引用](./migrate-rules.md#what-is-never-rewritten)，例如 `declare module 'vitest'`、`vitest/package.json` 以及声明了 `@nuxt/test-utils` 的包中的 `vitest` 导入。若仍有这些引用，请[保留对 `vitest` 的直接依赖](./migrate-rules.md#when-vitest-is-directly-required)，版本与 Vite+ 内置的确切版本一致。
   - **Vitest 4 → 5 的手动步骤：** `vp migrate` 会添加 `clearMocks: false` 和 `perFile: true` 兼容设置（[存在例外](./vitest-v5.md#preserve-existing-behavior)），并重写简单的 `test.sequential` 和 `toThrow('')`，但即使还有必须修复的 `REVIEW` 项，默认仍会以 `0` 退出。即使无法访问网页 URL，也要在本地阅读 `REVIEW` 消息和 `node_modules/vite-plus/docs/guide/vitest-v5.md`。将自定义匹配器声明从 `Assertion<T>` 改为 `Assertion<R, T>`（`R` 为第一个参数，表示返回类型，`T` 为第二个参数，表示接收值的类型，例如 `R extends void | Promise<void> = void, T = unknown`），或在 `Matchers<R, T>` 上声明方法。泛型参数的**默认值必须匹配**，否则 TypeScript 会报告 `TS2428`。对于 Vitest 5，请将 `@testing-library/jest-dom` 升级到 `>=8.0.0`。如果 `tsc --noEmit` 仍在库的 `.d.ts` 文件中报告 `TS2428`/`TS2320`，请设置 `skipLibCheck: true`，并在 `.ts` 文件中使用 `@ts-expect-error` 探测用例检查匹配器类型，切勿在 `.d.ts` 中检查。在 `test.setupFiles` 列出的文件或每个使用 jest-dom 匹配器的测试文件中，通过 `import '@testing-library/jest-dom/vitest'` 注册这些匹配器。对所有 `resolves`/`rejects` 断言及包含这些断言的回调返回的 Promise，都要使用 await 等待或直接返回，确保测试或钩子会等待整条调用链（在 Vitest 5 中，未等待的断言会导致测试失败）。`forEach` 会忽略返回的 Promise，请使用 `for...of` 搭配 `await`，或使用 `await Promise.all(items.map(...))`。还要运行 `npm run typecheck` 和 `npm run test:cov`，仅靠 `vp test` 通过无法证明类型和覆盖率阈值仍然有效。
   - **从 Jest 迁移（[Jest 迁移指南](./migrate-jest.md)）：** `vp migrate` 只会针对 Jest 发出警告，不会修改 Jest 测试和软件包。将 `jest.config.*` 移入 `vite.config.ts` 的 `test` 中（把 `setupFiles` 和 `setupFilesAfterEnv` 合并到 `test.setupFiles`。映射 `moduleNameMapper` 条目时，共用路径使用 `resolve.alias`，SVG 替换等仅用于测试的模拟使用 `test.alias`。使用绝对路径，并通过 `^.*` 锚定扩展名正则表达式。设置 `test.environment: 'jsdom'`，再删除 `jest.config.*` 和 `vitest.config.*`，避免它们遮蔽 `vite.config.ts`）。将 `jest.*` 调用重写为 `vi`，从 `vite-plus/test` 导入测试 API，将 `tsconfig.json` 的 `types` 中的 `'jest'` 替换为 `'vite-plus/test/globals'`（如需直接使用未导入的 `vi`、`expect` 等全局变量，请设置 `test.globals: true`，也可以显式从 `vite-plus/test` 导入）。将初始化文件中的导入切换到 `@testing-library/jest-dom/vitest`（切勿使用 Jest 根入口）。将 `declare namespace jest` 中的自定义匹配器类型重新声明在 `declare module 'vite-plus/test'` 的 `interface Matchers<R extends void | Promise<void> = void | Promise<void>, T = unknown>` 上，并加上 `import 'vite-plus/test'`。同步匹配器返回 `R`，异步匹配器返回 `Promise<void>`。等 `npm test`（`vp test`）、`npm run typecheck` 和 `vp build` 通过后，再移除 `jest`、`ts-jest`/`babel-jest`、`@types/jest` 和 `jest-environment-*`。
3. **配置：**将 `eslint.config.*`、`.prettierrc*`、`.oxlintrc.json`、`.oxfmtrc.json`、`tsdown.config.*`、`tsup.config.*`、`jest.config.*` 和 `.lintstagedrc*` / `lint-staged.config.*` 中的设置迁入 `vite.config.ts` 的 `lint`、`fmt`、`pack`、`test` 和 `staged` 中，再删除独立配置文件。验证通过后再删除旧钩子配置，详见 [Git 钩子工具](#git-hook-tools)。Vite+ 不读取 `.oxlintrc.json`、`.oxfmtrc.json`、`oxlint.config.ts`、`oxfmt.config.ts`、`jest.config.*` 或独立的 lint-staged 配置。要保留 `oxlint.config.ts` 或 `oxfmt.config.ts`，请[在 `vite.config.ts` 中导入](./migrate-rules.md#oxlint-and-oxfmt-typescript-configs)。测试配置应保存在 `vite.config.ts` 中。Vitest 会在 `vite.config.*` **之前**加载 `vitest.config.*`，只要 `vitest.config.*` 存在，就会忽略 `vite.config.ts` 中的 `test` 设置。
   - **从 ESLint 迁移（[详情](#eslint)）：** Oxlint 默认的 `correctness` 类别报告**警告**（退出码 0），且不包含 `pedantic`/`restriction`/`nursery` 中的推荐规则（`no-fallthrough`、`no-prototype-builtins`、`typescript/no-empty-object-type`、JS 的 `no-undef`）。请检查 **`.js` 和 `.ts` 两类文件**实际生效的 ESLint 规则（例如使用 `eslint --print-config`），保留各规则的严重级别和作用范围（对于未经修改的推荐预设，顶层保留 JS 的 `'no-undef': 'error'`，仅在 TS 覆盖项中禁用与 TS 检查重复的 JS 规则），为类型感知规则设置 `options: { typeAware: true }`，并且**不要**在 TS 覆盖项中禁用核心规则 `no-unused-vars`、`no-array-constructor` 或 `no-unused-expressions`（Oxlint 将 `typescript/*` 作为这些规则的别名）。
   - **从 Prettier 迁移（[详情](#prettier)）：** 将选项复制到 `fmt` 中（或运行 `vp fmt --migrate=prettier`，然后在删除 Prettier 文件前验证 `fmt`）。若要匹配 Prettier 的默认值，请显式设置 `printWidth` 和 `sortPackageJson`（Oxfmt 默认为 `100` 和 `true`，Prettier 则为 `80` 和 `false`），并将 `.prettierignore` 中的条目移到 `fmt.ignorePatterns`。
   - **从 tsup 迁移（[详情](#tsup)）：** 将 `noExternal` 移到 `deps.alwaysBundle`，`external` 移到 `deps.neverBundle`。对于设置了 `"type": "module"` 的 `package.json`，如果导出路径指向 `.js`/`.d.ts`，请设置 `fixedExtension: false`，并更新 `tsconfig.json` 的 `include`。
   - **从 tsx 迁移（[详情](#tsx)）：** 使用 `vpx <file>`、`vpx --watch <file>`（切勿使用 `vpx watch` 或 `-w`）、`node --import vite-plus/register`，并在 shebang 中保留 `#!/usr/bin/env vpx`。
   - **从 Husky / lint-staged 迁移（[详情](#git-hook-tools)）：** 将暂存文件规则复制到 `staged`，将 `.husky/` 钩子复制到 `.vite-hooks/`（用 `vp staged` 替换 `lint-staged`，并移除 Husky v8 的 `_/husky.sh` 引导语句）。在运行 `vp hooks enable --replace-husky` 之前移除 `husky` 并设置 `"prepare": "vp config"`。等 `vp hooks status` 报告 `.vite-hooks/_` 且 `git hook run pre-commit` 成功后，再删除 `.husky/`、`lint-staged` 以及旧钩子工具和配置（请遵循 [Git 钩子工具](#git-hook-tools)中完整的六步顺序）。
4. **导入检查：** 启用 Vite+ 的代码检查规则，让 `vp lint` 报告所有残留的 `vitest` 导入：

   ```ts
   lint: {
     jsPlugins: [{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }],
     rules: { 'vite-plus/prefer-vite-plus-imports': 'error' },
   },
   ```

5. **脚本：** 将 `vite` 改为 `vp dev`，`vite build` 改为 `vp build`，`vite preview` 改为 `vp preview`，`vitest` 改为 `vp test`，`eslint` 改为 `vp lint`（移除 `--cache` 等 ESLint 专属选项），`oxlint` 改为 `vp lint`，`prettier --write` 改为 `vp fmt`，`prettier --check` 改为 `vp fmt --check`，`oxfmt` 改为 `vp fmt`，`tsdown` / `tsup` 改为 `vp pack`，`tsx <file>` 改为 `vpx <file>`，`tsx watch <file>` 改为 `vpx --watch <file>`（切勿使用 `vpx watch` 或 `-w`），`node --import tsx` 改为 `node --import vite-plus/register`，`#!/usr/bin/env tsx` 改为 `#!/usr/bin/env vpx`，`lint-staged` 改为 `vp staged`，`prepare: "husky"` 改为 `"vp config"`（切勿将 `--replace-husky` 放入 `prepare`）。保留兼容的参数。
6. **验证：** 搜索源文件、测试和脚本中是否仍有应迁移的 `'vitest'`、`'tsdown'`（包括子路径和动态 `import()`），或配置中的 `'vite'` 说明符（[应保留的情况](./migrate-rules.md#what-is-never-rewritten)除外。如果未启用 `vite-plus/prefer-vite-plus-imports`，`vp test` 仍会静默解析内置或被提升的 `vitest`）。还要搜索脚本、CI 工作流和钩子，检查是否仍有调用已移除工具的命令，例如 `npx eslint` 或 `pnpm exec tsdown`。然后运行 `vp install`、`vp check` 和 `vp test`。应用还要运行 `vp build`，库还要运行 `vp pack`。如果迁移了钩子，请再运行 `vp hooks status`、`vp staged` 和 `git hook run pre-commit`。

## Usage

```bash
vp migrate
vp migrate <path>
vp migrate --no-interactive
vp migrate --no-interactive --strict

# Without global `vp` installed (do not run `npx vite-plus migrate`):
npx --package=vite-plus vp migrate --no-interactive
# Skip optional hooks, agent, and editor setup files:
npx --package=vite-plus vp migrate --no-interactive --no-hooks --no-agent --no-editor
```

## 目标路径 {#target-path}

位置参数 `PATH` 是可选的。

- 如果省略，`vp migrate` 会迁移当前目录
- 如果提供，则会迁移指定的目标目录
- 对于 monorepo，目标必须是工作区根目录。Vite+ 无法迁移单个工作区成员，因为迁移会更新所有成员共享的包管理器配置、catalog 和 lockfile

```bash
vp migrate
vp migrate my-app
```

## 选项 {#options}

- `--agent <name>` 会将代理指令写入项目。使用 `agents` 生成 `AGENTS.md`，也可以使用 `claude`、`gemini`、`copilot`、`cursor` 或 `jetbrains`。多个名称用逗号分隔。
- `--no-agent` 跳过代理指令设置
- `--editor <name>` 在项目中写入 `vscode`、`zed` 或 `jetbrains` 的编辑器配置文件
- `--no-editor` 跳过编辑器配置设置
- `--hooks` 会设置 pre-commit 钩子，也可以[接替 `.git/hooks` 中的现有钩子](#git-hook-tools)
- `--no-hooks` 跳过钩子设置
- `--no-interactive` 在无提示模式下运行迁移。
- 如果迁移报告包含警告，`--strict` 会将成功时的退出码从 `0` 改为 `1`。命令会先打印报告并保留所有更改。
- `--full` - 即使 `vite-plus` 已在 `package.json` 中，也执行完整设置（ESLint、Prettier、tsup、tsx、oxnode、ts-node、钩子、代理）。不带 `--full` 时，已有 Vite+ 项目只执行升级

默认情况下，警告不影响退出码。`--strict` 会统计当前迁移报告中的警告，包括不支持的对象形式 `manualChunks`、Vitest 的 `REVIEW` 项和待批准的构建。项目即使已是最新，报告中的警告仍会计入。原本就失败的操作会保留原退出码。

单独的信息消息、设置提示和**需要手动跟进**的步骤不计入统计。仅在设置期间打印的警告也一样。例如，`--hooks` 检测到 [Husky](#git-hook-tools) 时会警告将保留现有钩子。只有这条警告时，退出码仍为 `0`。

`--strict` 不会执行额外的检查。已是最新的项目可能跳过 Rolldown 兼容性检查，因此即使仍有对象形式的 `manualChunks`，再次运行也可能以 `0` 退出。请单独运行 `vp build` 验证结果。

## 迁移流程 {#migration-flow}

`migrate` 命令旨在快速将现有项目迁移到 Vite+。以下是该命令执行的操作：

- 更新项目依赖
- 在需要时重写导入
- 将特定工具的配置合并到 `vite.config.ts`
- 将脚本更新为 Vite+ 命令集
- 可以设置提交钩子
- 可以写入代理和编辑器配置文件
- 格式化已迁移的项目

有关确切的依赖、源代码重写和包管理器行为，请参见 [迁移规则](./migrate-rules.md)。

大多数项目在运行 `vp migrate` 后仍需要进一步手动调整。

升级至 Vitest 5 前，请阅读[兼容性设置与审查清单](./vitest-v5.md)和 [Vitest 上游迁移指南](https://vitest.dev/guide/migration/)。预检会在更新依赖前检查原有测试运行器版本和 Node 运行时。请保留原始锁文件，并在重试前解决阻塞项。

### 在模板和示例中保留上游导入 {#keeping-upstream-imports-in-templates-and-examples}

如果根目录的 `vite.config.ts` 启用了 `vite-plus/prefer-vite-plus-imports`，请在 `lint.overrides` 中添加以下条目，以便在模板和示例中保留 `vite` 和 `vitest` 导入。

```json
{
  "files": ["templates/**", "examples/**"],
  "rules": { "vite-plus/prefer-vite-plus-imports": "off" }
}
```

`vp migrate`、`vp lint --fix` 和 `vp check --fix` 在重写 Vite 和 Vitest 导入时都会使用该覆盖项。Oxlint 相对于根配置目录匹配文件模式。之后匹配到的覆盖项可以重新启用该规则。

迁移会保留为 `vitest`、`@vitest/browser` 和 `@vitest/browser-preview` 的保留导入提供支持的依赖。如果工作区外的模板从根项目导入 `vitest`，根项目就会保留该依赖。迁移移除 `tsdown` 开发依赖时，仍会将 `tsdown` 导入重写为 `vite-plus/pack`。

## 推荐工作流程 {#recommended-workflow}

运行迁移之前：

- 对于尚未使用 Vite+ 的项目，请先升级到 Vite 7+ 和 Vitest 4+，若项目使用 electron-vite，也请升级到 6+
- 确保了解需要保留的现有 lint、格式化或测试设置

运行迁移之后：

- 运行 `vp install`
- 运行 `vp check`
- 运行 `vp test`
- 运行 `vp build`（如果您要构建库，则运行 `vp pack`）

## 迁移提示 {#migration-prompt}

查看并复制此提示到你的 coding agent，以将现有项目迁移到 Vite+：

<CopyPrompt :prompt="migrationPrompt" label="View Migration Prompt" />

## 从 Vite+ 0.3 升级到 1.0 {#upgrade-from-vite-03-to-10}

Vite+ 1.0 包含 Vitest 5 的破坏性变更。请同时阅读 [Vite+ 兼容性指南](./vitest-v5.md)和[上游迁移指南](https://vitest.dev/guide/migration/)。

库项目构建也会使用 tsdown 0.23。有关选项变更和新默认值，请查看 [pack 配置迁移规则](./migrate-rules.md#pack-configuration)和[上游发行说明](https://github.com/rolldown/tsdown/releases/tag/v0.23.0)。

在迁移识别出旧测试运行器之前，请保留项目原有的依赖和锁文件。先更新项目依赖可能导致迁移无法保留 v4 行为。请从工作区根目录使用以下任一方式。

### 使用全局 CLI {#with-the-global-cli}

Upgrade the [global CLI](./upgrade.md#global-vp) to your target 1.0 release, then run `vp migrate --no-interactive`. For a preview, follow the [preview installation instructions](./upgrade.md#global-vp-preview).

### 不使用全局 CLI {#without-the-global-cli}

使用满足 `^22.18.0 || ^24.11.0 || >=26.0.0` 的现有 Node.js 运行时。直接通过包管理器运行目标版本的迁移工具，无须先将它添加到项目中。以 `1.12.0` 版本为例：

::: code-group

```bash [pnpm]
pnpm dlx --package=vite-plus@1.12.0 vp migrate --no-interactive
```

```bash [npm]
npx --package=vite-plus@1.12.0 vp migrate --no-interactive
```

:::

将 `1.12.0` 替换为目标发行版。对于预览版，请使用 PR 中的版本，并在 `vp` 命令前将 `--registry=https://registry-bridge.viteplus.dev` 传给 `pnpm` 或 `npx`。请在 `--package` 中显式指定版本，确保运行的是目标迁移工具，而非旧的本地 CLI。

迁移后，完成依赖安装，并使用更新后的本地 CLI 验证：

::: code-group

```bash [pnpm]
pnpm install
pnpm exec vp check
pnpm exec vp test
pnpm exec vp build
```

```bash [npm]
npm install
npm exec -- vp check
npm exec -- vp test
npm exec -- vp build
```

:::

如果库项目使用 pack 命令，请用 `vp pack` 代替 `vp build`。也请运行已配置的浏览器、覆盖率和基准测试套件。

### 审查升级 {#review-the-upgrade}

对于现有 Vite+ 项目，请使用默认升级流程。如果还要重新执行项目设置，请添加 `--full`。解决阻塞项，并在提交前审查按文件列出的报告。有关各模式的范围，请参阅[升级与完整设置](./migrate-rules.md#upgrade-vs-full-setup)。

迁移后的项目通过验证后，请[检查是否可以移除生成的 v4 兼容性设置](./vitest-v5.md#remove-unneeded-compatibility-settings)，且无需改动代码或只需进行少量局部修复。如果移除需要大量测试变更或无法验证结果，请暂时保留兼容设置。

对于库项目，在 `vp pack` 成功运行后，请审查生成的 [tsdown 兼容性设置](#tsdown)。采用新默认值前请先阅读链接的文档，并结合软件包使用方检查生成的导入和声明。

### 复制升级提示 {#copy-prompt}

查看并复制此提示到你的 coding agent，以升级现有的 Vite+ 0.3 项目：

<CopyPrompt :prompt="upgradePrompt" label="View Upgrade Prompt" />

## 特定工具迁移 {#tool-specific-migrations}

### Vitest

Vitest 通过 `vp migrate` 自动迁移。`vite-plus` 在 `vite-plus/test*` 下重新导出上游的 `vitest@5.1.2`，因此在 Node 模式下运行测试只需安装一次 `vite-plus`，无须再直接安装 `vitest`。

对于浏览器模式，可以使用 `vite-plus` 中包含的基础浏览器 runtime（`@vitest/browser`）和 Preview 提供程序（`@vitest/browser-preview`）。如果要使用 Playwright 或 WebdriverIO，还需要选择加入对应的提供程序（`@vitest/browser-playwright` 或 `@vitest/browser-webdriverio`）及其框架 peer（`playwright` 或 `webdriverio`）。

`vp migrate` 会添加与捆绑 Vitest 版本一致的 Playwright 提供程序，并确保安装其框架 peer。可以从 `vite-plus/test/browser-playwright` 导入该提供程序。

对于 WebdriverIO，请从社区维护的 `@vitest/browser-webdriverio` 导入。迁移会恢复旧版 Vite+ 提供程序导入，确保提供程序版本至少为 `5.0.0`，并添加与捆绑运行器相匹配的 `@vitest/browser` override。之后的提供程序升级和框架 peer 由你自行管理。请参阅[社区 WebdriverIO 提供程序](./vitest-v5.md#community-webdriverio-provider)。

手动迁移时，请将所有导入更新到 `vite-plus/test*`（按照[入口和软件包](./vitest-v5.md#entry-points-and-packages)中的表格，将 `vitest/reporters` 和 `vitest/coverage` 映射到 `vite-plus/test/node`，将 `vitest/environments`/`vitest/snapshot` 映射到 `vite-plus/test/runtime`），不要一律改成 `vitest/*`：

即使 `vp migrate` 以 `0` 退出，也请检查以下 Vitest 4 → 5 的手动迁移项。迁移工具只会将它们标记为 `REVIEW`，或通过临时的 v4 兼容设置处理：

- **自定义匹配器扩展和 jest-dom 类型：** 将 `interface Assertion<T>` 改为 `interface Assertion<R extends void | Promise<void> = void, T = unknown>`，同步方法返回 `R`，异步方法返回 `Promise<void>`，也可以使用 `interface Matchers<R extends void | Promise<void> = void | Promise<void>, T = unknown>`。使用 `Matchers` 可避免泛型默认值冲突。请确保合并声明中扩展的泛型参数默认值完全相同（否则会报 `TS2428`）。将 `@testing-library/jest-dom` 升级到 `>=8.0.0`（Vitest 5 的对等依赖范围），以消除其 `TS2428` 错误。如果 `tsc --noEmit` 仍在 `node_modules` 的 `.d.ts` 文件中报告 `TS2428`/`TS2320`，请设置 `skipLibCheck: true`。如果有效的 jest-dom 调用被拒绝，请参见[审查清单](./vitest-v5.md#review-checklist)。在 `test.setupFiles` 列出的文件或每个使用 jest-dom 匹配器的测试文件中，通过 `import '@testing-library/jest-dom/vitest'` 注册匹配器。为了进行类型检查，请将 TypeScript 初始化文件包含在 `tsconfig.json` 中，或将 `@testing-library/jest-dom/vitest` 添加到 `compilerOptions.types`。`types` 条目只会加载声明。在 `tsconfig.json` 的 `types` 中指定全局类型时，请使用 `'vite-plus/test/globals'` 替代 `'vitest/globals'`，这样就无须将 `vitest` 列为直接依赖。
- **未等待的异步断言：** 在非 `async` 回调中（例如在 `.then(() => { ... })` 内）执行 `expect(promise).resolves.toBe(...)` 会导致 Vitest 5 测试失败。请在回调中等待或返回该断言，同时也要等待或返回 `.then(...)` 调用，确保测试或钩子等待整条调用链。`forEach` 会忽略返回的 Promise，因此请使用 `for...of` 搭配 `await`，或使用 `await Promise.all(items.map(...))`。开启 `lint.options.typeAware` 后，`vp lint` 会通过 `typescript/no-floating-promises` 标记许多此类情况，但如果你将 Promise 赋给变量，或将其返回给 `forEach` 等忽略返回值的调用方，就无法检测到。
- **模拟调用历史（`clearMocks`）：** Vitest 5 默认启用 `clearMocks: true`。如果测试需要断言初始化阶段或 `beforeAll` 中发生的调用，请设置 `test.clearMocks: false`（`vp migrate` 会将其作为兼容性设置添加，[存在例外](./vitest-v5.md#preserve-existing-behavior)），或显式设置模拟对象。
- **覆盖率阈值和版本：** 请将 `@vitest/coverage-v8` 固定为内置 Vitest 的确切版本（`5.1.2`）。如果 `coverage.thresholds` 设置了 `perFile: true`，各个 glob 阈值也要分别设置它，因为 Vitest 5 不再继承此值。`vp migrate` 只会处理直接写在配置中的阈值。如果使用了 `mergeConfig`、展开语法、自定义包装函数，或通过变量设置 `coverage` 或 `thresholds`，请[自行检查](./vitest-v5.md#preserve-existing-behavior)。请确认当某个源文件的覆盖率低于阈值时，覆盖率检查确实会失败。
- **`vitest.config.*` 的优先级：** `vp migrate` 不会删除已有的 `vitest.config.*`。Vitest 会优先加载 `vitest.config.*`，然后才是 `vite.config.*`。为了只保留一份测试配置，请将 `test` 设置移入 `vite.config.ts` 并移除 `vitest.config.*`。

```ts
// before
import { playwright } from '@vitest/browser-playwright';
import { describe, expect, it, vi } from 'vitest';
import { defineConfig } from 'vitest/config';

const { page } = await import('@vitest/browser/context');

// 之后
import { defineConfig } from 'vite-plus';
import { describe, expect, it, vi } from 'vite-plus/test';
import { playwright } from 'vite-plus/test/browser-playwright';

const { page } = await import('vite-plus/test/browser/context');
```

`vp migrate` 会保留 `declare module 'vitest'` 和 `declare module '@vitest/browser*'`。若保留 `declare module 'vitest'`，请同时保留对 `vitest` 的直接依赖，版本必须与 Vite+ 内置版本完全一致。若要移除它，请按照 [Vitest 5 指南](./vitest-v5.md#resolve-migration-findings)同时将副作用导入和匹配器扩展改为 `vite-plus/test`。请先检查[其他需要 Vitest 的用法](./migrate-rules.md#when-vitest-is-directly-required)。

### Jest

`vp migrate` 不会自动迁移 Jest。它会检测 `jest` 和 `jest.config.*`，并打印警告，引导你阅读内置于 `node_modules/vite-plus/docs/guide/migrate-jest.md` 的指南。

请按照 [Jest 迁移指南](./migrate-jest.md)将 `jest.config.*` 移到 `vite.config.ts` 的 `test` 中，将 `jest.*` API 转换为从 `vite-plus/test` 导入的 `vi`，迁移 `moduleNameMapper`（通过 `^.*` 锚定扩展名正则表达式，并使用绝对路径替换）和初始化文件，将 `@testing-library/jest-dom` 切换为 `@testing-library/jest-dom/vitest`，替换 `tsconfig.json` 中的 `'jest'` 全局类型，并移除 `jest`、`ts-jest`/`babel-jest`、`@types/jest` 和 `jest-environment-*`。

### ESLint

`vp migrate`（已有 Vite+ 项目使用 `vp migrate --full`）会借助 `@oxlint/migrate` 将根目录的 ESLint 扁平配置（`eslint.config.*`）转换为 `vite.config.ts` 中的 `lint` 块。转换时会使用 `--with-nursery` 保留 `no-undef` 等 nursery 规则，如果根目录的 `tsconfig*.json` 文件未使用 `baseUrl`，还会加上 `--type-aware`。迁移会移除已被替代且项目文件未导入的 ESLint 依赖，以及整个工作区中的 ESLint 配置文件，并将 `eslint` 脚本重写为 `vp lint`。如果 monorepo 中有包级 ESLint 配置未被根配置导入，请先保存这些包专用的规则，迁移后再将它们添加到根目录的 `lint.overrides`（如果在运行 `vp migrate` 前添加自定义 `lint` 块，迁移就会将转换后的根配置留在 `.oxlintrc.json` 中，供手动合并）。

手动迁移 ESLint 扁平配置时：

- **插件和预设：** 在 `lint.plugins` 中声明内置的 Oxlint 插件（例如 `['typescript']`）。Oxlint 默认的 `correctness` 类别会报告警告（退出码 `0`）。设置 `categories: { correctness: 'error' }` 可以将该类别提升为错误，但部分 ESLint 和 TypeScript-ESLint 推荐规则不属于 `correctness`，包括 `pedantic`/`restriction` 规则（例如 `no-fallthrough`、`no-prototype-builtins` 和 `typescript/no-empty-object-type`）以及 `nursery` 中的 `no-undef` 等 JS 规则（Oxlint 默认关闭）。要匹配你的 ESLint 规则集，请运行 `vp migrate`（已有 Vite+ 项目运行 `vp migrate --full`）并检查有关跳过规则的警告。手动迁移时，请检查 **`.js` 和 `.ts` 两类文件**实际生效的 ESLint 规则（例如使用 `eslint --print-config`），显式配置受支持的等效规则，在停用 ESLint 前保留各规则实际生效的严重级别和文件范围。
- **JS 与 TypeScript 的覆盖项：** `tseslint.configs.recommended` 只对 `**/*.{ts,tsx,mts,cts}` 文件禁用 `no-undef` 和其他由 TypeScript 检查的 JS 规则。手动迁移未修改的 `js.configs.recommended` 和 `tseslint.configs.recommended` 预设时，请在顶层保留针对 JS 文件的 `'no-undef': 'error'`，仅在 `lint.overrides` 中的 `['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts']` 覆盖项内禁用与 TypeScript 检查重复的 JS 规则（如果自定义了这些规则，则匹配项目中实际生效的严重级别和范围）。
- **类型感知检查：** 为 `typescript/no-floating-promises` 等类型感知规则设置 `options: { typeAware: true }`。添加 `typeCheck: true` 还可在 `vp lint` 期间运行 TypeScript 类型检查。
- **忽略规则：** 只将 ESLint 扁平配置中的全局 `ignores` 对象（只含 `ignores`，可选包含 `name` 的对象）移到顶层 `lint.ignorePatterns`。对于有作用域的 `ignores`（包含 `files`、`rules`、`languageOptions`、`plugins` 或 `settings` 等其他键的对象），请用 `lint.overrides[].excludeFiles` 保留其作用域，避免这些文件在所有其他规则下也被跳过。`lint.ignorePatterns` 使用 gitignore 风格的匹配方式，因此 ESLint 中原本只在根目录匹配的简单模式（如 `'config.js'`）会匹配所有子目录。要限定到根目录，请在开头加斜杠（`'/config.js'`）。
- **TypeScript 规则别名：** Oxlint 将 `typescript/no-unused-vars`、`typescript/no-array-constructor` 和 `typescript/no-unused-expressions` 映射为对应核心规则的别名。不要在 TypeScript 覆盖项中禁用核心规则，否则会同时关闭两者。
- **依赖和脚本：** 从 `devDependencies` 中移除 ESLint 软件包（`eslint`、`@eslint/js`、`typescript-eslint`、`eslint-config-prettier` 及已被替代的 ESLint 插件），保留 `typescript`，删除 `eslint.config.*`，将 `eslint` 脚本重写为 `vp lint`，并去掉 `--cache` 等 ESLint 专属选项。

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  lint: {
    plugins: ['typescript'],
    categories: {
      correctness: 'error',
    },
    ignorePatterns: ['dist/**'],
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
});
```

配置详情和 JS 插件支持参见[代码检查指南](/guide/lint)。

### Prettier

`vp migrate`（现有 Vite+ 项目可用 `vp migrate --full`）会执行完整的 Prettier 迁移：运行 `vp fmt --migrate=prettier`，删除旧的 Prettier 配置文件（`.prettierrc*`、`prettier.config.*`），从 `devDependencies` 中移除 `prettier`、插件和可共享配置，除非[项目文件仍在使用它们](./migrate-rules.md#dependency-rules)，并将 `package.json` 中的 `prettier` 脚本重写为 `vp fmt`。配置格式不受支持或已有自定义 `fmt` 块时，会保留 Prettier。它还会从转换后的 lint 配置中移除 `eslint-plugin-prettier` 及其 `prettier/prettier` 规则。如果项目保留 ESLint 且已安装该插件，则也会保留 `prettier` 和对应配置文件。

单独运行 `vp fmt --migrate=prettier` 只会转换 Prettier 配置，并将其合并到 `vite.config.ts` 的 `fmt` 块中（如果已有 `fmt` 块，则跳过转换）。请确认设置已合并到 `fmt` 中（如果跳过了转换，请手动合并），再删除旧的 Prettier 配置文件、移除 `prettier` 依赖并重写 `package.json` 脚本。

手动迁移时：

- **选项和默认值：** 将 Prettier 选项移入 `vite.config.ts` 中的 `fmt`，并删除独立的配置文件。Oxfmt 默认为 `printWidth: 100`（Prettier 为 `80`）和 `sortPackageJson: true`（Prettier 为 `false`），若要保留 Prettier 的默认值，请显式设置它们。
- **忽略模式：** Oxfmt 默认从当前工作目录加载 `.prettierignore`（除非传入 `--ignore-path`），因此从子目录运行 `vp fmt` 时，建议将其中的条目复制到根目录 `vite.config.ts` 中的 `fmt.ignorePatterns` 并移除 `.prettierignore`。
- **依赖和脚本：**从 `devDependencies` 移除 `prettier`、其插件（例如 `prettier-plugin-tailwindcss` 和 `@prettier/plugin-xml`）及可共享配置（例如 `@acme/prettier-config`）。如果 `lint.jsPlugins` 包含 `eslint-plugin-prettier`，也请移除该条目、`prettier/prettier` 规则以及该软件包。将 `prettier --write` 重写为 `vp fmt`，将 `prettier --check` 重写为 `vp fmt --check`。

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  fmt: {
    printWidth: 80,
    singleQuote: true,
    sortPackageJson: false,
    ignorePatterns: ['dist/**'],
  },
});
```

配置详情参见[格式化指南](/guide/fmt)。

### tsup

将 `tsup.config.*` 的选项移入 `vite.config.ts` 中的 `pack` 块，删除 `tsup.config.*`，从 `devDependencies` 中移除 `tsup`，并将 `tsup` 脚本重写为 `vp pack`。如果 `tsconfig.json` 的 `include` 列出了 `tsup.config.ts`，请更新该项（将其替换为 `vite.config.ts`）。

| `tsup` 选项 | `vp pack`（`tsdown`）选项 |
| ----------------- | ----------------------------------------------------------------------------------------- |
| `noExternal`      | `deps.alwaysBundle`                                                                       |
| `external`        | `deps.neverBundle`                                                                        |
| `publicDir: true` | `copy: { from: 'public', rename: '.' }`（`copy: 'public'` 会创建 `dist/public`） |
| `bundle: false`   | `unbundle: true`                                                                          |
| `outExtension` | `outExtensions`（接收规范化的 `format`，例如 `format === 'es'` 而非 `'esm'`） |

如果 `publicDir` 是字符串，请将该路径用作 `from`，例如将 `publicDir: 'assets'` 改为 `copy: { from: 'assets', rename: '.' }`。

`entry`、`format`、`dts`、`sourcemap`、`clean` 和 `banner` 等常用选项可直接沿用。

- **输出扩展名（`fixedExtension: false`）：** `vp pack`（tsdown）在 Node 上默认使用 `fixedExtension: true`，生成 `.mjs`/`.d.mts` 和 `.cjs`/`.d.cts`。对于设置了 `"type": "module"` 的库，如果 `package.json` 中的 `exports`、`module` 或 `types` 指向 `./dist/*.js` 和 `./dist/*.d.ts`，请在 `pack` 中设置 `fixedExtension: false`（或将 `package.json` 更新为使用 `.mjs`/`.d.mts`）。
- **打包提示（`deps.onlyBundle: false`）：** 使用 `deps.alwaysBundle` 和 `dts: true` 打包运行时依赖时，设置 `deps.onlyBundle: false` 可关闭打包提示，同时避免在生成声明文件时触发条目未使用的提示。

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: ['src/index.ts'],
    format: ['esm', 'cjs'],
    dts: true,
    fixedExtension: false,
    deps: {
      alwaysBundle: ['bundled-pkg'],
      onlyBundle: false,
    },
  },
});
```

详情参见[打包指南](/guide/pack)和[打包配置](/config/pack)。

### tsdown

对于 tsdown 0.23，`vp migrate` 会更新 `pack` 块和 `tsdown.config.*` 中受支持的静态选项。现有 Vite+ 项目和工作区包即使不使用 `--full` 也会执行此迁移。选项映射和需要手动审查的情况，请参阅 [Pack 配置迁移规则](./migrate-rules.md#pack-configuration)。

如果项目安装的 tsdown 版本低于 0.23 或无法确定，转换会在缺少相应设置时插入 `deps.resolveDepSubpath: true`，并在启用 ATTW 检查时插入 `attw.profile: 'strict'`，以保留原有默认行为。对于 Vite+ pack 配置，迁移会读取已安装的 `vite-plus/dist/toolchain.json`，包括重写导入前就已导入 `vite-plus/pack` 的 `tsdown.config.*` 文件。独立的 tsdown 配置使用其已安装的 tsdown 版本。缺少此清单的旧版 Vite+ 会保留原来的默认设置。已经使用 tsdown 0.23 或更高版本的项目不会添加这些默认值。如果安装的独立 tsdown 低于 0.16，针对 Node.js 的构建还会添加 `fixedExtension: false` 以保留文件名，除非工作区根配置设置了其他值。没有配置文件时请使用 `vp pack --no-fixed-extension`。若未安装 tsdown，请自行设置该选项。每个插入的设置都附带 `tsdown <0.23 compatibility` 或 `tsdown <0.16 compatibility` 注释，含文档链接和移除指引。显式设置保持不变。

首次运行 `vp pack` 时请保留这些设置。验证通过后，再检查软件包是否可以采用新的默认值：

- 移除 `deps.resolveDepSubpath: true` 可[按原样保留外部子路径导入](https://tsdown.dev/options/dependencies#deps-resolvedepsubpath)。请确认使用者能够解析生成的导入。
- 移除插入的 `attw.profile: 'strict'` 会选择 `esm-only` [解析配置](https://tsdown.dev/options/lint#profiles)，并跳过 `node10` 和 CommonJS 解析检查。如果软件包需要这些检查，请保留 `strict`。
- 移除 `fixedExtension: false` 会[将输出切换](https://tsdown.dev/reference/api/Interface.UserConfig#fixedextension)为固定的 `.mjs` 和 `.cjs` 扩展名。请同时更新 `package.json` 中的路径。

接受移除某个设置时，也请一并删除其生成的注释。每次变更后运行 `vp pack` 和软件包使用者检查。如果无法验证结果，请保留该设置。

如果项目使用 `tsdown.config.ts`，请将其中的选项移动到 `vite.config.ts` 的 `pack` 块中：

```ts [tsdown.config.ts] {4-6}
import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: ['src/index.ts'],
  dts: true,
  format: ['esm', 'cjs'],
});
```

```ts [vite.config.ts] {4-8}
import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: ['src/index.ts'],
    dts: true,
    format: ['esm', 'cjs'],
  },
});
```

合并后删除 `tsdown.config.ts`。有关完整配置参考，请参见 [打包指南](/guide/pack)。

### tsx

用 `vpx` 替换 `tsx` 命令，并在没有任何地方引用 `tsx` 后，将它从 `devDependencies` 中移除：

| `tsx` 用法 | Vite+ 对应写法 |
| -------------------- | -------------------------------------------------- |
| `tsx <file>`         | `vpx <file>`                                       |
| `tsx watch <file>` | `vpx --watch <file>`（不能用 `vpx watch` 或 `vpx -w`） |
| `node --import tsx`  | `node --import vite-plus/register`                 |
| `#!/usr/bin/env tsx` | `#!/usr/bin/env vpx`                               |

- **未全局安装 `vp` 时的 shebang 脚本：** 保留 `#!/usr/bin/env vpx`，不要改成 `#!/usr/bin/env -S node --import vite-plus/register`。如果只在本地安装了 `vite-plus` 而没有全局 `vp`，请通过 `npm run <script>`、`vp run` 或 `PATH="$PWD/node_modules/.bin:$PATH" ./scripts/foo.ts` 执行 shebang 脚本，方式与 `#!/usr/bin/env tsx` 相同。

编译器和监视模式的差异参见[从 tsx 迁移](/guide/vpx#coming-from-tsx)及[从 tsx 到 `vpx`](./migrate-rules.md#tsx-to-vpx)。

### lint-staged

Vite+ 用其自身的 `staged` 块（在 `vite.config.ts` 中）取代了 lint-staged。`vp staged` 从 `vite.config.ts` 中的 `staged` 块读取配置，而不是从独立的 lint-staged 配置文件读取。独立的非 JSON 格式 `.lintstagedrc` 和 `lint-staged.config.*` 不会被自动迁移。

将您的 lint-staged 规则移动到 `staged` 块中：

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  staged: {
    '*': 'vp check --fix',
  },
});
```

当没有现有的钩子策略负责此工作流时，`vp migrate` 可以迁移受支持的 lint-staged 规则，并删除旧配置和依赖。如果保留了现有的钩子工具，请继续保留 lint-staged，直到您手动转换该钩子策略。有关详情，请参见[提交钩子指南](/guide/commit-hooks)和[Staged 配置参考](/config/staged)。

### Git hook tools

`vp migrate` 命令不会自动转换 Husky 设置。检测到 Husky 时，Vite+ 会保留其钩子、生命周期脚本、配置和依赖不变，并显示警告。您可以使用[提交钩子指南](/guide/commit-hooks)手动迁移项目。

项目已有的 Vite+ 钩子也会保留。只有找不到现有钩子策略时，才会添加默认的暂存文件工作流。如果项目仍使用 Prettier 格式化，默认命令为 `vp check --fix --no-fmt`，避免提交时用 Oxfmt 重新格式化文件。如果脚本或 `vite.config.ts` 中的任务运行 `vp fmt`，或运行不带 `--no-fmt` 的 `vp check`，命令则仍为 `vp check --fix`。如果 `vite.config.ts` 已有自己的 `fmt` 或 `check` 设置，或迁移无法在不执行文件的情况下判断（例如文件导入了其他设置），也会保留该命令。

如果项目用了其他钩子工具，`vp migrate` 会保留现有配置并显示警告。即使你在交互提示中选择设置钩子，或直接传入 `--hooks`，也会如此。Vite+ 通过两种方式识别这些工具：

- `package.json` 有名为 `lefthook`、`simple-git-hooks` 或 `yorkie` 的依赖或顶层字段。
- 项目存在 `lefthook`、`pre-commit` 或 `prek` 的配置文件，例如 `lefthook.yml`、`.pre-commit-config.yaml` 或 `prek.toml`。对于 `pre-commit` 和 `prek`，Vite+ 只检查配置文件，不检查 `package.json`。

Git 已在运行 `.git/hooks` 中的钩子时，例如你自己编写的钩子或 `git lfs install` 添加的钩子，`vp migrate` 同样会跳过钩子设置并发出警告。一旦 Vite+ 设置 `core.hooksPath`，Git 就会忽略该目录。要保留这些钩子，请将它们复制到 `.vite-hooks/`，再运行 `vp migrate --hooks`。Vite+ 使用 `sh` 运行钩子，忽略 shebang，因此如果脚本用其他语言编写，请从简短的 `sh` 钩子调用它，例如 `bash scripts/pre-commit.sh`。Vite+ 支持[这些钩子名称](/guide/commit-hooks#vp-hooks)。如果没有复制，`--hooks` 会接替原有钩子。

如果 `.vite-hooks/` 中已经存在受支持名称的钩子，说明项目已经使用 Vite+ 钩子。这时，`vp migrate` 会忽略其他钩子工具的配置文件和 `.git/hooks` 中的钩子，但仍会检查 `package.json`。

当现有钩子仍生效时，`vp migrate` 会保留它们运行的 `oxlint`、`oxfmt` 和 `vitest` 依赖，以及它们读取的 [Oxlint 和 Oxfmt 配置](/guide/migrate-rules#references-to-oxlint-and-oxfmt-configs)。其中包括各种目录里或通过 `--config` 选中的 lint-staged、nano-staged 配置中的命令，也包括钩子启动的本地脚本与 `package.json` 脚本中的命令。ESLint 等其他被替换的工具不会保留，但迁移报告会列出哪些钩子仍在运行它们。

要手动从 Husky（或其他钩子工具）迁移，请按顺序执行以下步骤：

1. 将暂存文件命令复制到 `vite.config.ts` 的 `staged` 中（把 `oxlint`、`oxfmt`、`eslint` 或 `prettier` 命令更新为 `vp lint --fix`、`vp fmt` 或 `vp check --fix`）。请保留 `.lintstagedrc*`、`lint-staged.config.*`、`package.json#lint-staged`、`lint-staged` 依赖以及当前钩子仍在调用的独立工具和配置（例如 `oxlint`、`oxfmt`、`eslint` 或 `prettier`），直到 `vp hooks status` 报告 `.vite-hooks/_` 且 `git hook run pre-commit` 成功。
2. 将钩子脚本从 `.husky/` 复制到 `.vite-hooks/`，将 `lint-staged` 替换为 `vp staged`，并移除 Husky v8 的引导语句（`. "$(dirname -- "$0")/_/husky.sh"`），因为 `.vite-hooks/` 不提供 `_/husky.sh`。只有独立的 POSIX `sh` 钩子（例如包括 `commit-msg` 在内的 Husky v9 钩子）可以原样复制，并接收 `$1` 等 Git 参数。验证切换成功前，请保留 `.husky/` 作为备用。
3. 从 `package.json` 中移除 `husky`，并将脚本更新为 `"prepare": "vp config"`（切勿将 `--replace-husky` 放进 `prepare`）。运行 `--replace-husky` 之前必须从 `package.json` 中移除 `husky`。
4. 运行 `vp hooks enable --replace-husky` 将 `core.hooksPath` 切换到 `.vite-hooks/_`。请注意，遇到链接工作树等保护条件时，`--replace-husky` 会跳过切换，但仍以 `0` 退出。如果跳过，请在 `package.json` 中恢复 `husky` 和 `"prepare"`，或先解决报告的保护条件再重试。
5. 确认 `vp hooks status` 报告 `.vite-hooks/_`，然后使用 `vp staged` 和 `git hook run pre-commit`（适用时还包括 `git hook run commit-msg -- <file>`）测试钩子，无须创建测试提交。
6. 只有在 `vp hooks status` 报告 `.vite-hooks/_` 且 `git hook run pre-commit`（以及其他所有迁移后的钩子）成功后，才移除 `.husky/`、旧的 lint-staged 配置文件（`.lintstagedrc*`、`lint-staged.config.*` 或 `package.json#lint-staged`）、`lint-staged` 依赖以及之前为旧钩子保留的独立工具和配置（例如 `oxlint`、`oxfmt`、`eslint` 或 `prettier`）。

如果需要在此克隆中再次关闭钩子，请使用 `vp hooks disable`。关于 Vite+ 钩子完整配置的更多信息，参见[提交钩子](/guide/commit-hooks)。

## 示例 {#examples}

```bash
# 迁移当前项目
vp migrate

# 迁移指定目录
vp migrate my-app

# 以无提示模式运行
vp migrate --no-interactive

# 在迁移期间写入代理和编辑器设置
vp migrate --agent claude --editor zed
```
