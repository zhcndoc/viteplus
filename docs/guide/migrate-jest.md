# 从 Jest 迁移到 `vp test`

`vp migrate` 不会转换 Jest 配置、测试中的 Jest API 或 Jest 软件包。它会打印警告并保留 Jest 文件，使测试在迁移前仍能运行。本指南介绍如何将测试从 Jest（`jest`、`ts-jest` 或 `babel-jest`、`jest-environment-*`）迁移到 Vite+ 自带的 Vitest 运行器（`vp test`）。

Vite+ 内置 Vitest 5。请从 `vite-plus/test` 导入测试 API，这样只安装一份 `vite-plus` 就能同时获得运行时和类型。

## 迁移目标 {#target-result}

- `package.json` 中包含 `vite-plus`（如需类型检查还要有 `typescript`），不再包含 `jest`、`ts-jest` 或 `babel-jest`、`@types/jest`、`jest-environment-*` 或 `@jest/globals`。
- 将 `jest.config.*` 和 `package.json` 中 `jest` 键的设置迁移到 `vite.config.ts` 的 `test` 中后，移除原文件和对应的键。
- `scripts.test` 运行 `vp test` 或 `vp test run`（例如 `"test": "vp test run"`），不再运行 `jest`。
- 测试文件从 `vite-plus/test` 导入 `describe`、`it` 或 `test`、`expect`、`vi`、`beforeEach` 以及其他钩子。所有文件均不再引用 `jest.*` 或导入 `@jest/globals`。

## 将 `jest.config.*` 转换为 `vite.config.ts` 中的 `test` {#convert-jest-config-to-test-in-vite-config-ts}

如果将配置合并到 `vite.config.ts` 中，请删除 `vitest.config.*`。Vitest 优先解析 `vitest.config.*`，然后才是 `vite.config.*`。只要 `vitest.config.*` 存在，就会静默忽略 `vite.config.ts` 中的 `test` 设置。

| Jest 选项 | Vitest（`vite.config.ts` 中的 `test`） |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `testEnvironment: 'jsdom'` | `test.environment: 'jsdom'`（`jsdom` 必须列在 `devDependencies` 中） |
| `testEnvironment: 'node'` | `test.environment: 'node'`（默认值） |
| `setupFiles` + `setupFilesAfterEnv` | 按顺序放入同一个 `test.setupFiles` 数组中（先放 `setupFiles` 条目，再放 `setupFilesAfterEnv` 条目）。Vitest 没有单独的 `setupFilesAfterEnv` 键，所有 `setupFiles` 都在测试框架安装后运行。将 `.cjs` 初始化脚本转换为 ESM，或保留为 `.cjs`/`.mjs`。Vitest 可加载 CommonJS 初始化文件，但其中的 `expect` 或全局变量只有在 `test.globals: true` 时才可用（建议改在 `.ts`/`.mts` 初始化文件中导入 `expect`）。 |
| `transform`（`ts-jest` / `babel-jest`） | 移除。Vite+ 原生编译 TypeScript 和 JSX，无须 `ts-jest` 或 Babel。如果 `ts-jest` 覆盖了 `tsconfig` 中的选项（如 `module: 'commonjs'`），请将 `tsconfig.json` 调整为 ESM（`module: 'ESNext'`、`moduleResolution: 'bundler'`）并移除这些覆盖项。 |
| `moduleNameMapper` 路径别名（`'^@/(.*)$': '<rootDir>/src/$1'`） | `resolve.alias`（对应用和测试均生效）或 `test.alias`：`{ '@': fileURLToPath(new URL('./src', import.meta.url)) }`。目录别名建议使用与前缀精确匹配的字符串键。 |
| `moduleNameMapper` 文件扩展名正则表达式（`'\\.svg$': '<rootDir>/test/svgMock.ts'`） | `test.alias: [{ find: /^.*\.svg$/, replacement: fileURLToPath(new URL('./test/svgMock.ts', import.meta.url)) }]`。**使用 `^` 和 `.*` 锚定正则表达式**。Vite 会对匹配的子串执行字符串替换，因此 `/\.svg$/` 会将 `./logo.svg` 转换为 `./test/svgMock.ts.svg`，无法替换完整路径。如果只有测试需要使用模拟模块，请将路径映射放在 `test.alias` 而非 `resolve.alias` 中，确保 `vp build` 仍会打包真实的 `.svg` 资源。 |
| `clearMocks` / `restoreMocks` | 在 `test` 下保留这两个名称。Jest 的 `clearMocks` 默认为 `false`，Vitest 5 默认为 `true`。如果测试依赖之前的调用历史，请设置 `clearMocks: false`。 |
| `resetMocks` | 将 `test.mockReset` 设为相同的值。例如，使用 `mockReset: true` 在每个测试之前重置模拟实现。 |
| `testMatch` / `testRegex` / `roots` | 使用相对于项目根目录的 `test.include` / `test.exclude` glob 模式。不要通过缩小 `include` 或扩大 `exclude` 的范围来隐藏旧的 Jest 测试文件，请转换每一个测试文件。 |
| `globals: true`（Jest 默认启用全局变量） | 在每个测试文件中从 `vite-plus/test` 导入测试 API（推荐）。如果为使用全局 `describe`/`it`/`expect` 而开启 `test.globals: true`，请注意 `vi` 在运行时也是全局变量，其类型来自 `tsconfig.json` 的 `compilerOptions.types` 中的 `'vite-plus/test/globals'`。请从 `types` 中移除 `'jest'`。 |

## 重写测试文件中的 `jest.*` 调用 {#rewrite-jest-calls-in-test-files}

从 `vite-plus/test` 进行 `import` 导入，并将 `jest` 替换为 `vi`：

| Jest | Vite+（`vite-plus/test`） |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `jest.fn()`                                                                | `vi.fn()`                                                                       |
| `jest.spyOn(obj, 'method')`                                                | `vi.spyOn(obj, 'method')`                                                       |
| `jest.mock('./mod', factory)` / `jest.unmock` / `jest.doMock` | `vi.mock` / `vi.unmock` / `vi.doMock`（参见下文关于提升的说明） |
| `jest.isMockFunction(fn)`                                                  | `vi.isMockFunction(fn)`                                                         |
| `jest.useFakeTimers()` / `jest.useRealTimers()`                            | `vi.useFakeTimers()` / `vi.useRealTimers()`                                     |
| `jest.advanceTimersByTime(ms)` / `jest.runAllTimers()`                     | `vi.advanceTimersByTime(ms)` / `vi.runAllTimers()`                              |
| `jest.clearAllMocks()` / `jest.resetAllMocks()` / `jest.restoreAllMocks()` | `vi.clearAllMocks()` / `vi.resetAllMocks()` / `vi.restoreAllMocks()`            |
| `jest.requireActual('./mod')` | `vi.importActual('./mod')`（异步调用，请在异步工厂函数中使用 `await`） |
| `import { ... } from '@jest/globals'` | 从 `vite-plus/test` 导入 |
| `toBeCalledWith` / `toBeCalledTimes` | 作为别名受到支持，建议使用 `toHaveBeenCalledWith` / `toHaveBeenCalledTimes` |
| `jest.setTimeout(ms)` | 将超时时间作为第三个参数传给 `test`/`describe`，或在配置中设置 `testTimeout` |

**模拟提升。** Vitest 将 `vi.mock` 提升到文件顶部。工厂函数不能引用通过 `const`/`let` 声明的顶层变量（请使用 `vi.hoisted` 或在工厂函数内创建模拟对象）。照常在文件顶部导入被模拟的模块，Vitest 会通过模拟注册表处理这些导入。

## 自定义匹配器和 `@testing-library/jest-dom` {#custom-matchers-and-testing-library-jest-dom}

**运行时设置。** 在 `test.setupFiles` 列出的 TypeScript 初始化文件中（合并 Jest 的 `setupFiles` 和 `setupFilesAfterEnv`）：

```ts
import '@testing-library/jest-dom/vitest';
import { expect } from 'vite-plus/test';

expect.extend({
  toBePositive(received: number) {
    const pass = typeof received === 'number' && received > 0;
    return { pass, message: () => `expected ${received} to be positive` };
  },
});
```

使用 `/vitest` 入口（`@testing-library/jest-dom/vitest`），**不要**使用 `'@testing-library/jest-dom'`。根入口会向 Jest 的全局 `expect` 注册匹配器（并引用 Jest 的 `expect` 全局变量），导致通过 `vp test` 运行的测试因 `expect is not defined` 或缺少匹配器而失败。jest-dom 6 和 jest-dom 8 都是如此。

**自定义匹配器类型。** Jest 的 `declare namespace jest` 块不会扩展 Vitest。迁移到 Vitest 5 时，请替换旧的 `Assertion<T> extends CustomMatchers<T>` 声明。`Matchers<R, T>` 的第一个参数表示断言结果，第二个参数表示接收到的值。

将同步匹配器的返回类型声明为 `R`。例如，`expect(5)` 使用 `Assertion<void, number>`，所以下面的 `toBePositive()` 在直接断言中返回 `void`。始终异步执行的匹配器即使在直接断言中也必须返回 `Promise<void>`。

```ts
import 'vite-plus/test';

declare module 'vite-plus/test' {
  interface Matchers<R extends void | Promise<void> = void | Promise<void>, T = unknown> {
    toBePositive(): R;
  }
}
```

如果未直接依赖 `vitest`，请按上例在导入和扩展时都使用 `vite-plus/test`。如果保留 `declare module 'vitest'`，则包含该声明的包需要直接依赖 `vitest`，并将其固定到 Vite+ 内置的确切版本。

在 TypeScript 测试中使用 `npm run typecheck` 验证返回类型。即使匹配器已经约束了参数类型，这项检查也能发现意外出现的 `any`。

```ts
import { expect, expectTypeOf } from 'vite-plus/test';

expectTypeOf(expect(5).toBePositive()).toEqualTypeOf<void>();
```

`vp lint` 通过 `vite-plus/vitest-matcher-types` 报告上述旧式写法。当 `vite.config.*` 有 `lint` 块时，此规则默认启用。如果 `tsc --noEmit` 未发现错误的结果类型，该规则会提供指向本指南的链接。如果是有意为其他测试运行器版本保留兼容性声明，可以在 `rules` 或共享的 `extends` 条目中将此规则设为 `'off'`，也可以通过 `overrides` 为匹配的文件设置。

**`jest-dom` 与 TypeScript 的 `skipLibCheck`。** 请确保 `tsconfig.json` 的 `compilerOptions.types` 中不包含 `'jest'` 和 `'@testing-library/jest-dom'` 根入口的类型（它们扩展的是 Jest）。在 `tsconfig.json` 中包含上面的 TypeScript 初始化文件以加载匹配器声明。如果 TypeScript 排除了该文件，请将 `@testing-library/jest-dom/vitest` 添加到 `compilerOptions.types` 并保留运行时导入。如果 `tsc --noEmit` 在 `node_modules/@testing-library/jest-dom` 或 `node_modules/vitest` 中报告 `TS2428`，请将 jest-dom 升级到 `8.0.0` 或更高版本，因为 jest-dom `6.x` 和 `7.x` 声明的是 `Assertion<T = any>`，而 Vitest 5 声明的是 `Assertion<R, T>`。所有版本都可能仍有 `TS2320`，因为 `@vitest/browser` 为部分 jest-dom 匹配器声明了不同的签名。这种情况下，请设置 `compilerOptions.skipLibCheck: true`，并使用参与类型检查的 `.ts` 探测文件验证匹配器类型（切勿使用 `.d.ts`，因为 `skipLibCheck` 会跳过它），其中应包含使用 `@ts-expect-error` 的反例。如果 TypeScript 拒绝 `toHaveTextContent(/pattern/)` 等有效调用，请[先加载 jest-dom 类型](./vitest-v5.md#review-checklist)。避免使用 `@types/jest` 作为变通方案。

## 类型检查、快照和验证 {#type-check-snapshots-and-validation}

- 保留 `typescript`。从 `tsconfig.json` 的 `compilerOptions.types` 中移除 `'jest'`。设置 `skipLibCheck: false` 时，如果测试中使用了 `process`，就要确保已安装 `@types/node`。
- 检查内联和外部快照的差异。设置 `CI=true` 并执行 `vp test run`，使快照缺失或不匹配时测试失败。在 POSIX Shell 中使用 `CI=true vp test run`。
- 删除 Jest 文件和软件包后，运行 `npm run typecheck`（`tsc --noEmit`）、`vp test run`、`vp lint`、`vp fmt --check` 和 `vp build`（或 `vp pack`）。
