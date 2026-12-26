# 迁移_eslint_svelte_runes

## `vp migrate --no-interactive`

迁移应将 Svelte rune 全局变量添加到 lint 覆盖配置中

```
VITE+ - Web 的统一工具链

◇ 已将 . 迁移到 Vite+ <version>
• Node <version>  pnpm <version>
• 已应用 4 项配置更新
• 已将 ESLint 规则迁移到 Oxlint
```

## `vpt print-file vite.config.ts`

Svelte 覆盖配置包含每个内置 rune，且均为只读全局变量

```
import { defineConfig } from 'vite-plus';

export default defineConfig({
  staged: {
    "*": "vp check --fix"
  },
  fmt: {},
  lint: {
    "plugins": [
      "oxc",
      "typescript",
      "unicorn"
    ],
    "categories": {
      "correctness": "warn"
    },
    "env": {
      "builtin": true
    },
    "rules": {
      "no-undef": "error",
      "vite-plus/prefer-vite-plus-imports": "error",
      "vite-plus/vitest-matcher-types": "error"
    },
    "overrides": [
      {
        "files": [
          "*.svelte",
          "**/*.svelte"
        ],
        "rules": {
          "no-inner-declarations": "off",
          "no-self-assign": "off"
        },
        "globals": {
          "$state": "readonly",
          "$derived": "readonly",
          "$effect": "readonly",
          "$props": "readonly",
          "$bindable": "readonly",
          "$inspect": "readonly",
          "$host": "readonly"
        }
      }
    ],
    "options": {
      "typeAware": true,
      "typeCheck": true
    },
    "jsPlugins": [
      {
        "name": "vite-plus",
        "specifier": "vite-plus/oxlint-plugin"
      }
    ]
  },
});
```

## `vp lint src/App.svelte`

有效的 Svelte rune 用法应通过 no-undef 检查

```
VITE+ - The Unified Toolchain for the Web

note: You are running `vp lint` as a Vite+ built-in command. If you meant to run the lint npm script, use `vpr lint` instead.
Found 0 warnings and 0 errors.
Finished in <duration> on 1 file with <n> rules using <n> threads.
```
