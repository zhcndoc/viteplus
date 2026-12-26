# 更新 Vite+

更新 `vite-plus` 及其相关项目依赖项。要升级全局 `vp` 二进制文件，请参阅[升级 Vite+](/guide/upgrade)。

## 使用 Migrate 更新

推荐使用 `vp migrate` 更新项目，它可以保持工具链依赖项一致。

更新项目依赖项前，请[通过包管理器运行目标迁移器](./migrate.md#without-the-global-cli)。

如果全局 CLI 比项目中的版本更新，运行 `vp migrate` 会将项目升级到该全局版本：

```bash
vp migrate
```

对于已经使用 Vite+ 的项目，migrate 仅执行工具链版本升级：在每个工作区软件包中，重新固定 `vite-plus`、`vite` -> `@voidzero-dev/vite-plus-core` 别名，以及 `vitest` 固定版本，使其与执行迁移的 CLI 中捆绑的版本一致。它会跳过首次设置步骤（Git 钩子、编辑器和代理文件、lint 迁移），因此版本升级不会重新修改你已经配置好的内容。传入 `--full` 可同时运行这些设置步骤。

## 手动更新

同时更新 `vite-plus` 和指向 `@voidzero-dev/vite-plus-core` 的 `vite` 别名。两个包的版本不同：核心版本编码了捆绑的 Vite 版本，例如 `8.3.5000` 对应 Vite `8.3.5`。安装前，请先查看该 `vite-plus` 版本所使用的别名：

```bash
npm view vite-plus@<version> dependencies.vite
# npm:@voidzero-dev/vite-plus-core@<core-version>
```

将 `vite` 别名设为该值。在工作区中声明这些内容的所有位置进行更新，包括 overrides 或 catalogs，然后安装依赖项以刷新 lockfile。此外，还要[更新 Vitest 固定版本](#更新-vitest-固定版本)，使其与捆绑的版本一致。安装后，`vp toolchain vite-plus-core` 会显示相同的核心版本。

<a id="dependency-bots"></a>

### 依赖机器人

Dependabot 和 Renovate 将 `vite-plus` 和 `vite` 别名视为两个版本不同的独立依赖。机器人可能只更新其中一个。此时 Vite+ 会在运行 Vite 命令之前停止，并提示你运行 `vp migrate`。

Renovate 可以将符合条件的 Vite+ 和 Vitest 更新合并到一个 PR 中。首次迁移时，`vp migrate` 会检查已有的 JSON、JSONC 或 JSON5 格式的 Renovate 配置。对于已使用 Vite+ 的项目，运行 `vp migrate --full` 可以再次检查。如果缺少 `group:vitePlus`，交互式运行会在将其添加到 `extends` 之前询问，默认选择 **Yes**。非交互式运行则会自动添加。编辑 `.json5` 文件时会保留已有注释、引号和格式。

如果配置用一个字符串指定了单个预设，迁移会将其保留在新 `extends` 列表的首位。要手动启用分组，请在已有预设之后追加 [`group:vitePlus` 预设](https://docs.renovatebot.com/presets-group/#groupviteplus)。

```json [renovate.json]
{
  "extends": ["config:recommended", "group:vitePlus"]
}
```

Renovate 仍可能在 Vite+ 内置某个 Vitest 版本之前就建议更新到该版本。合并机器人的更新前，请确认 `vite` 别名与 `npm view vite-plus@<version> dependencies.vite` 的输出一致，且 [Vitest 固定版本](#updating-the-vitest-pin)与内置版本一致。如果任一版本不同，请在机器人的分支上运行 `vp migrate`。迁移会固定匹配的别名、覆盖项和 Vitest 版本。

如果没有全局 CLI，请通过包管理器运行本页中的 `vp` 命令，例如 `pnpm exec vp toolchain vitest`。

<a id="updating-the-vitest-pin"></a>

### 更新 Vitest 固定版本

如果你使用 `vp migrate` 进行迁移，项目会将 `vitest` 固定为精确版本，以便整个项目与捆绑的 `vp test` 运行器共享同一份 Vitest。该固定版本位于包管理器的 override 区块中：

- **npm / Bun：** `package.json` 中 `overrides` 下的 `vitest` 条目
- **Yarn：** `package.json` 中 `resolutions` 下的 `vitest` 条目
- **pnpm：** `pnpm-workspace.yaml` 中 `overrides` 下的 `vitest@*` 条目。如果你的 `package.json` 已经有 `pnpm` 字段，则该条目位于 `package.json` 中的 `pnpm.overrides` 下。当 `package.json` 定义了 `pnpm.overrides` 时，pnpm 会忽略 `pnpm-workspace.yaml` 中的 overrides。

Vite+ 版本可能会升级捆绑的 Vitest。由于该固定版本也适用于 `vite-plus` 自身的 `vitest` 依赖项，过期的固定版本会导致即使升级了 `vite-plus`，仍然安装之前的运行器——使 Vitest 的内部机制（mocks、`expect`、运行器状态）在固定版本和 `vp test` 加载的版本之间发生分裂。

升级 `vite-plus` 后，将 `vitest` 重新固定为 Vite+ 当前捆绑的版本。使用以下命令检查该版本：

```bash
vp toolchain vitest
```

然后将 `vitest` override 设置为该精确版本，并重新安装依赖项。

::: details 为什么 pnpm overrides 使用 `@*`
在 pnpm 中，受管理的键使用显式的 `@*` 范围（`vite@*`、`vitest@*`）。pnpm 会通过替换每个清单（包括导入器清单）中声明的 spec 来应用 override。裸键会匹配任何 spec，包括 `catalog:`。`@*` 范围会使 override 仅作用于传递依赖和 peer 声明使用的 semver 范围，同时保留 `catalog:` 引用不变。因此，`vp up` 不再将它们重写为具体版本。
:::

<a id="preview-builds"></a>

## 预览版本

在[安装全局 CLI 的预览版本](/guide/upgrade#global-vp-preview)后，在项目中运行 migrate，将本地 `vite-plus` 移动到相同的构建版本：

```bash
vp migrate
```

Migrate 会将桥接注册表写入 `.npmrc`。对于 Yarn Berry，它会将注册表写入 `.yarnrc.yml`。它会将 `vite-plus` 和 `vite` 别名固定为匹配的 `0.0.0-commit.<sha>` 版本。`vite` 别名指向 `@voidzero-dev/vite-plus-core`。如果项目 CI 必须测试预览版本，请提交注册表行。

安装完成后，运行 `vp toolchain` 以显示选定的版本。测试完成后，将 `vite-plus` 设置为 `latest`，并在声明 `vite` 别名的所有位置将其设置为 `npm:@voidzero-dev/vite-plus-core@latest`。从 `.npmrc` 或 `.yarnrc.yml` 中移除预览桥接设置，并恢复之前的 registry。然后运行 `vp install`。
