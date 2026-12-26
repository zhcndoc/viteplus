# 测试

`vp test` 使用 [Vitest](https://vitest.dev) 运行测试。

Vite+ 依赖 Vitest `5.1.2`，该版本要求 Node `^22.18.0 || ^24.11.0 || >=26.0.0`。对于现有项目，请在更新依赖之前先按照[升级至 Vitest 5](./vitest-v5.md) 操作。

`vp test` 会优先从 `vite-plus` 的依赖项解析 Vitest，然后再从你的项目中解析。

## 概述

`vp test` 基于 [Vitest](https://vitest.dev/) 构建，因此你获得了一个 Vite 原生的测试运行器，可以复用你的 Vite 配置和插件，支持 Jest 风格的断言、快照和覆盖率，并且能干净地处理现代 ESM、TypeScript 和 JSX 项目。

请从 `vite-plus/test` 而非 `vitest` 导入测试 API，这样只需安装一次 `vite-plus`，无须直接安装 `vitest`：

```ts [src/example.test.ts]
import { describe, expect, it, vi } from 'vite-plus/test';
```

`vp test` 在运行时仍会解析内置的 `vitest`（而 `npm` 等扁平安装器还可能将它提升），因此残留的 `'vitest'` 导入可能在测试中悄然通过，却在 TypeScript 或 pnpm 等严格的包管理器下失败。移除 `vitest` 时，请务必将测试导入改为 `'vite-plus/test'`。

对于浏览器模式的子路径（`vite-plus/test/browser*`），请参阅 [迁移 Vitest](/guide/migrate#vitest)。

::: info
`vp test` 始终运行内置的 Vitest 命令。如果你的项目在 `package.json` 中也有一个 `test` 脚本，而你想运行该脚本，请运行 `vp run test`。请参阅[内置命令与脚本](/guide/run#built-in-commands-vs-scripts)。
:::

## 用法

```bash
vp test
vp test watch
vp test run --coverage
```

::: info
与单独使用 Vitest 不同，`vp test` 默认不会保持在监视模式。当你想要进行一次正常的测试运行时，使用 `vp test`；想要进入监视模式时，使用 `vp test watch`。
:::

## 配置

将测试配置直接放在 `vite.config.ts` 中的 `test` 块内，这样所有配置都集中在一处。我们不建议在 Vite+ 中使用 `vitest.config.ts`。

::: warning
`vitest.config.*` 优先于 `vite.config.ts`
Vitest 会先查找 `vitest.config.*`，再查找 `vite.config.*`。只要存在 `vitest.config.ts`、`vitest.config.mts` 或 `vitest.config.js` 文件，就会忽略 `vite.config.ts` 中的 `test` 块。`vp migrate` 不会合并或移除 `vitest.config.ts`。将配置合并到 `vite.config.ts` 中时，请同时删除 `vitest.config.*`。
:::

### 匹配器扩展和全局类型 {#matcher-augmentations-and-globals-types}

- 在 `Matchers<R, T>` 或 `Assertion<R, T>` 上为 `expect.extend` 声明自定义匹配器。如果没有对 `vitest` 的直接依赖，请同时使用 `import 'vite-plus/test'` 和 `declare module 'vite-plus/test'`。保留 `declare module 'vitest'` 则需要直接依赖 `vitest`，并将其固定到 Vite+ 内置的确切版本。无论哪种情况，都应从 `vite-plus/test` 导入测试 API。
- 要在运行时注册 jest-dom 匹配器，请在 `test.setupFiles` 列出的文件或每个使用这些匹配器的测试文件中添加 `import '@testing-library/jest-dom/vitest'`。根入口面向 Jest。为了进行类型检查，请将 TypeScript 初始化文件包含在 `tsconfig.json` 中，或将 `@testing-library/jest-dom/vitest` 添加到 `compilerOptions.types`。`types` 条目只加载声明。升级到 `@testing-library/jest-dom` 8 可使其 `vitest` 对等依赖与 Vitest 5 对齐。
- 如果测试通过 `test.globals: true` 使用全局 `test`、`expect` 或 `vi`，且未直接依赖 `vitest`，请在 `tsconfig.json` 的 `compilerOptions.types` 中添加 `"vite-plus/test/globals"`，替代 `"vitest/globals"`。

正在从 Jest 迁移？请参见[从 Jest 迁移到 `vp test`](./migrate-jest.md)。

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
  },
});
```

如需完整的 Vitest 配置参考，请参阅 [Vitest 配置文档](https://vitest.dev/config/)。

## 浏览器模式 {#browser-mode}

`vp install` 不会下载 Vitest 的[浏览器模式](https://vitest.dev/guide/browser/)配合 Playwright 使用的浏览器。要在每次安装后下载它们，请将 `playwright install` 添加到 `prepare` 脚本中。例如，使用无头 Chromium 时：

```json [package.json]
{
  "scripts": {
    "prepare": "vp config && playwright install --only-shell chromium"
  }
}
```

这会运行项目自己的 Playwright，因此安装的是测试所需的浏览器修订版。如果下载失败，`vp install` 也会失败。

Yarn 2+ 安装时不会运行 `prepare`。对于私有的 Yarn 2+ 项目，请改用 `postinstall`。

其他浏览器和选项参见 [Playwright 浏览器文档](https://playwright.dev/docs/browsers)。有关 CI 和容器的说明，参见[浏览器模式测试](/guide/docker#browser-mode-tests-vitest-playwright)。
