# 代码检查

`vp lint` 和 `vp check` 使用 Vite+ 自带的 Oxlint 版本。在项目中单独安装 `oxlint` 不会改变该版本。

## 概述

`vp lint` 基于 [Oxlint](https://oxc.rs/docs/guide/usage/linter.html) 构建，Oxlint 是 Oxc 的 linter。它被设计为大多数前端项目中 ESLint 的快速替代方案，内置支持核心 ESLint 规则和许多流行的社区规则。

使用 `vp lint` 对项目进行 lint 检查，使用 `vp check` 可以同时完成格式化、lint 检查和类型检查。

## 用法

```bash
vp lint
vp lint --fix
vp lint --type-aware
```

## 配置

直接在根目录的 `vite.config.ts` 中的 `lint` 块内配置 lint，这样所有配置都可以集中在一个位置。我们不建议在 Vite+ 中使用 `oxlint.config.ts` 或 `.oxlintrc.json`。

`vp lint` 会从工作目录查找配置，因此从包目录运行时，如果包配置中没有自己的 `lint` 块，就会使用根配置。相对文件参数的含义保持不变。请使用 [`lint.overrides`](/guide/monorepo#root-config-with-overrides) 设置特定文件或包的规则，不要在包配置中添加 `lint` 块。

如果工作区根目录存在 `lint` 块，`vp check` 会使用该配置，即使命令是在包目录中运行。包配置不能替换 `vp check` 的这些 lint 设置。

显式使用 `vp lint -c <path>` 或 `vp lint --config <path>` 可选择其他配置。否则，Oxlint 会查找最近的、包含 `lint` 块的 `vite.config.*` 文件。支持的扩展名包括 `.js`、`.mjs`、`.ts`、`.cjs`、`.mts` 和 `.cts`。嵌套配置不会覆盖单个文件的设置。

对于上游规则集、选项和兼容性详情，请参阅 [Oxlint 文档](https://oxc.rs/docs/guide/usage/linter.html)。

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  lint: {
    ignorePatterns: ['dist/**'],
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
});
```

默认情况下，Oxlint 的 `correctness` 类别会报告**警告**（`'warn'`，退出码为 `0`）。设置 `categories: { correctness: 'error' }` 可将此类别提升为错误，但部分 ESLint 和 TypeScript-ESLint 推荐规则不属于 `correctness`，包括 `pedantic`/`restriction` 规则（例如 `no-fallthrough`、`no-prototype-builtins` 和 `typescript/no-empty-object-type`）以及 `nursery` 中的 `no-undef` 等 JS 规则（Oxlint 默认关闭）。要匹配你的 ESLint 规则集，请运行 `vp migrate`（已有 Vite+ 项目运行 `vp migrate --full`）并检查有关跳过规则的警告。手动迁移时，请检查 **`.js` 和 `.ts` 两类文件**实际生效的 ESLint 规则（例如使用 `eslint --print-config`），并显式配置受支持的等效规则，在停用 ESLint 前保留每条规则实际生效的严重级别和文件范围。例如，若使用未经修改的 `js.configs.recommended` 和 `tseslint.configs.recommended` 预设（其中 `tseslint.configs.recommended` 只对 `**/*.{ts,tsx,mts,cts}` 文件禁用 `no-undef` 及其他由 TypeScript 检查的 JS 规则），请在顶层保留针对 JS 文件的 `'no-undef': 'error'`，并且仅在 `['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts']` 覆盖项中禁用与 TypeScript 检查重复的 JS 规则。

Oxlint 将 `typescript/no-unused-vars`、`typescript/no-array-constructor` 和 `typescript/no-unused-expressions` 作为对应核心规则的别名。不要在 TypeScript 覆盖项中关闭核心规则，因为关闭核心规则会将两者同时禁用。

### Vitest 自定义匹配器类型 {#vitest-custom-matcher-types}

如果 `vite.config.*` 包含 `lint` 块，Vite+ 就会默认启用 `vite-plus/vitest-matcher-types`。它会报告 Jest 自定义匹配器声明和不兼容的 Vitest 5 `Assertion`/`Matchers` 扩展，包括旧式的 `Assertion<T> extends CustomMatchers<T>` 写法。同步匹配器应声明 `Matchers<R>` 并返回 `R`。如果声明需要接收值的类型 `T`，请使用 `Matchers<R, T>`。仅包含异步匹配器的接口可以省略两个参数，让每个方法都返回 `Promise<void>`。参见[从 Jest 迁移](/guide/migrate-jest#custom-matchers-and-testing-library-jest-dom)和 [Vitest 5 匹配器类型](/guide/vitest-v5)。

分阶段迁移期间，只要最近的 `package.json` 中仍有脚本运行 Jest（例如 `jest --ci` 或 `vp exec jest --ci`），该规则就会允许 Jest 匹配器声明。工作区根目录可通过 `jest --projects` 或根目录 `package.json` 或 Jest 配置中的字面量 `projects` 条目选择成员。目录路径或带有 `rootDir` 的项目对象也可选中没有独立 Jest 配置的成员。此规则还会识别指向成员配置文件的路径及 `<rootDir>` 前缀，绝不会执行配置。如果根目录运行 Jest 且无法确定所选项目，该规则只会在有独立 Jest 配置且没有 `vp test` 脚本的成员中允许 Jest 声明。它仍会检查该成员中的 Vitest 声明，以及其他已切换到 `vp test` 的包中的 Jest 声明。仅仅残留 `jest` 或 `@types/jest` 依赖不会禁用检查。

该规则从语法层面检查声明，因此即使调用方丢弃结果导致普通的 `tsc --noEmit` 检查通过，它也能发现错误的匹配器结果类型。它不会启用类型感知检查或无关的导入重写。支持多个 Vitest 版本的可复用包会保留兼容性声明。设置 `'vite-plus/vitest-matcher-types': 'off'` 可显式禁用该规则。`extends` 条目控制继承的配置，`overrides` 条目控制匹配的文件。

## 类型感知型 Lint 检查

建议在 `lint` 块中同时启用 `options.typeAware` 和 `options.typeCheck`：

- `options.typeAware: true` 启用需要 TypeScript 类型信息的类型感知检查规则（例如 `typescript/no-floating-promises`）
- `options.typeCheck: true` 还会在执行 `vp lint` 和 `vp check` 时报告 TypeScript 编译器的类型错误

Vite+ 使用 [tsrs](https://github.com/oxc-project/tsrs)，它是 TypeScript 7 编译器的 Rust 移植版。其 `tsrs-lint` 可执行文件为 Oxlint 提供类型信息，支持直接通过 `vp lint` 和 `vp check` 进行类型检查。

## JavaScript 插件

如果你正在从 ESLint 迁移，并且仍然依赖一些关键的基于 JavaScript 的 ESLint 插件，Oxlint 提供了 [JS 插件支持](https://oxc.rs/docs/guide/usage/linter/js-plugins)，可以帮助你在完成迁移的同时继续运行这些插件。

JS Plugins 还支持为 Oxlint [编写你自己的自定义规则](https://oxc.rs/docs/guide/usage/linter/writing-js-plugins.html)。

### 编写你自己的规则

从 `vite-plus/lint/plugins` 导入插件编写 API：

```js [lint/my-plugin.js]
import { definePlugin, defineRule } from 'vite-plus/lint/plugins';

const noFoo = defineRule({
  meta: { messages: { noFoo: 'Do not name things "foo".' } },
  create(context) {
    return {
      Identifier(node) {
        if (node.name === 'foo') {
          context.report({ node, messageId: 'noFoo' });
        }
      },
    };
  },
});

export default definePlugin({
  meta: { name: 'my' },
  rules: { 'no-foo': noFoo },
});
```

在 `lint.jsPlugins` 下注册插件并启用其规则：

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  lint: {
    jsPlugins: ['./lint/my-plugin.js'],
    rules: {
      'my/no-foo': 'error',
    },
  },
});
```

对于规则测试，可以从 `vite-plus/lint/plugins-dev` 使用 `RuleTester`。

两个入口点都会重新导出 Vite+ 随附的副本。因此，API 始终与内置的 Oxlint 保持一致。

请使用它们，而不要将 `@oxlint/plugins` 或 `oxlint` 添加为直接依赖。单独锁定版本的副本可能会与加载插件的 linter 产生偏差。此外，在 pnpm 的严格布局下，如果每个包含插件的包都没有声明该依赖，它也无法从插件文件中解析出来。

`vp migrate` 会为你重写现有的 `oxlint` 和 `@oxlint/plugins` 导入。请参阅 [Oxlint JS 插件导入](/guide/migrate-rules#oxlint-js-plugin-imports)。`vite-plus/prefer-vite-plus-imports` 规则会报告任何重新出现的导入。
