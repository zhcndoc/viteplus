# RFC：用 tsrs-lint 替换 tsgolint

状态：提议在下一版本中发布。

## 用户体验

升级 `vite-plus` 后，tsrs 将成为 `vp lint` 和 `vp check` 中类型感知 lint 和类型检查的默认后端。已启用这些检查的项目无需额外设置即可受益于 tsrs 的性能改进。用户可继续使用现有命令和配置，无需单独安装 `tsrs`。

## 设计

Oxlint 仍是 lint 工具的前端。本地 `vite-plus` 包内置 `tsrs-lint`，并通过共享的 [`resolve-lint.ts`](../packages/cli/src/resolve-lint.ts) 解析器选用它。版本输出和工具链元数据都会标明 `tsrs`。

## 依赖变更

| 依赖 | 变更前 | 变更后 |
| ------------------------- | ------------------------------------------- | ---------------------------------- |
| lint 工具前端 | `oxlint` | 不变 |
| 生产环境后端 | `oxlint-tsgolint@7.0.2007` | `tsrs@7.1.0-beta.tsrs2` |
| 后端平台包 | `@oxlint-tsgolint/*`：六个可选包 | `@tsrs/*`：八个可选包 |

开发和生产环境安装均使用 tsrs。项目的 `typescript` 依赖和独立 `tsc` 任务保持不变。

## 兼容性和发布注意事项

- tsrs 面向 TypeScript `7.1.0-beta`，因此编译器诊断可能发生变化。
- 启用 `lint.options.typeCheck` 时，tsrs 仅针对 Oxlint 根据路径和忽略模式选中的文件报告编译器诊断。这与 tsgolint 一致，程序中的其他文件仍提供类型信息。
- tsrs 为所有 Vite+ 目标提供原生包，包括 Windows ARM64。在所有受支持的平台上运行相同的后端。
- 由于最初引导发行版的信任级别较高，早期的 tsrs 版本需要设置 pnpm 信任例外。从 `7.1.0-beta.tsrs7` 开始，tsrs 使用分阶段发布，满足 `trustPolicy: no-downgrade`。参见[上游发布方式的变更](https://github.com/oxc-project/tsrs/pull/1151)。
