# 分阶段配置

`vp staged` 只从 `vite.config.ts` 的 `staged` 块中读取暂存文件规则，会忽略独立的 `.lintstagedrc*` 和 `lint-staged.config.*` 文件。参见[提交钩子](/guide/commit-hooks)。

在 monorepo 中，`vp staged` 会从当前目录向上查找到工作区根目录，使用最近的、定义了 `staged` 的 `vite.config.ts`。任务会从该配置所在的目录运行，指定了 `--cwd` 时则从指定目录运行。因此，没有自己的 `staged` 块的包会像提交钩子一样使用根目录的规则。

可以直接声明规则，也可以从配置函数返回。配置函数和任务函数都支持异步。Vite 插件钩子无法添加或覆盖任务。如果只有插件提供了规则，`vp staged` 会报告缺少 `staged` 块，并以状态码 `1` 退出。

## 示例

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  staged: {
    '*': 'vp check --fix',
  },
});
```

使用按扩展名匹配的 glob 模式和命令数组，针对不同文件类型运行不同的工具（`vp fmt` 默认将格式化结果直接写回文件，因此无须 `--write` 选项）：

```ts [vite.config.ts]
import { defineConfig } from 'vite-plus';

export default defineConfig({
  staged: {
    '*.{ts,js}': ['vp lint --fix', 'vp fmt'],
    '*.{json,md}': 'vp fmt',
  },
});
```
