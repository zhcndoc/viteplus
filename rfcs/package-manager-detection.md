# RFC: Package Manager Detection

## Summary

Document how Vite+ determines which package manager (pnpm/yarn/npm/bun) a project uses. This detection runs automatically before package management commands (`vp install`, `vp add`, `vp remove`, etc.) and drives PM-specific behavior including command translation, lockfile handling, workspace configuration, and matching package-manager shims.

## Detection Algorithm

Vite+ uses a strict priority-ordered algorithm to detect the package manager. The first match wins.

### Priority 1: `packageManager` field in `package.json`

The highest-priority signal. If the root `package.json` contains a `packageManager` field, it is used unconditionally.

```json
{
  "packageManager": "pnpm@10.19.0"
}
```

**Format**: `<name>@<semver>[+<hash>]`

- `name` must be one of: `pnpm`, `yarn`, `npm`, `bun`
- `semver` must be valid (e.g., `10.19.0`, `4.0.0`)
- Optional integrity hash suffix: `pnpm@10.0.0+sha512.abc123...` (see [Integrity Hashes](#integrity-hashes))

**Errors**:

- 未知名称 → 无论版本为何，均报 `UnsupportedDeclaration` 错误。运行包管理器的命令以及 `vp env install pm`、`vp env use pm` 和 `vp env print pm` 均会失败。shim 和其他 `vp env` 命令不选择任何包管理器。
- Invalid semver → `PackageManagerVersionInvalid` error

**Reference**: [Node.js Corepack packageManager field](https://nodejs.org/api/packages.html#packagemanager)

The explicit field also controls matching package-manager shims, including aliases generated for that manager. If a project declares `packageManager: "npm@11.14.0"`, the `npm` and `npx` shims run npm 11.14.0. Other aliases follow the same rule: `pnpm`/`pnpx`, `yarn`/`yarnpkg`, and `bun`/`bunx`. If the project declares `pnpm`, `yarn`, or `bun`, invoking `npm` still runs npm; Vite+ never translates one package-manager shim command into another.

When `devEngines.packageManager` is also declared, the `packageManager` field still drives selection, but Vite+ warns when the field's name or version does not satisfy the devEngines constraint (this warning becomes a hard error in a future release; npm already errors in this situation). See [RFC: devEngines Support](./dev-engines.md).

### Priority 2: `devEngines.packageManager` field in `package.json`

If there is no `packageManager` field, Vite+ checks `devEngines.packageManager`, following the [devEngines spec](https://github.com/openjs-foundation/package-metadata-interoperability-working-group/blob/main/devengines-field-proposal.md):

```json
{
  "devEngines": {
    "packageManager": {
      "name": "pnpm",
      "version": "^11.0.0",
      "onFail": "download"
    }
  }
}
```

- Accepts a single object or an array of objects; entries are evaluated in order and the first entry with a supported `name` wins.
- `name` must be one of `pnpm`, `yarn`, `npm`, `bun`. Unsupported names are skipped in array form. When no entry names a supported package manager, the effective `onFail` of the last entry decides: `ignore`/`warn` continue down the detection chain, `error`/`download` fail with a clear message.
- `version` 可以是精确版本、semver 范围或省略（任意版本均满足）。对于 pnpm 范围，如果 pnpm 执行该命令时会切换到 `pnpm-lock.yaml` 锁定的版本，就优先解析为该版本（见 [dev-engines 第 3.2 节](./dev-engines.md#32-resolving-a-devenginespackagemanager-entry)）。其他范围以及没有可用锁定信息的 pnpm 范围使用已配置注册表缓存中满足条件的最高版本。如果没有匹配的版本，Vite+ 会向注册表请求精简的元数据文档，并选择满足条件的最新版本。默认排除预发布版，除非范围本身包含预发布标记且没有稳定版满足该范围。
- A range source is never frozen into an exact `packageManager` field; the range stays the source of truth.
- `onFail` is otherwise parsed and preserved but not yet acted on: a selected (supported) entry whose version cannot be resolved or downloaded surfaces an error rather than falling back. See the RFC's [Deferred / Future Work](./dev-engines.md#deferred--future-work).

See [RFC: devEngines Support](./dev-engines.md) for the full semantics (conflict handling, doctor checks, and the deferred `onFail` matrix).

### Priority 3: Lockfiles

If neither `packageManager` nor `devEngines.packageManager` is found, Vite+ checks for lockfiles in the workspace root. Checked in this order:

| File                  | Detected PM | Notes                            |
| --------------------- | ----------- | -------------------------------- |
| `pnpm-workspace.yaml` | pnpm        | Workspace definition file        |
| `pnpm-lock.yaml`      | pnpm        | Lockfile                         |
| `yarn.lock`           | yarn        | Lockfile                         |
| `.yarnrc.yml`         | yarn        | Yarn Berry (v2+) configuration   |
| `package-lock.json`   | npm         | Lockfile                         |
| `bun.lock`            | bun         | Text-format lockfile (preferred) |
| `bun.lockb`           | bun         | Binary-format lockfile (legacy)  |

从锁文件检测时，版本设为 `"latest"`（在下载时解析）。来自 Yarn 1 的 `yarn.lock`（`# yarn lockfile v1`）则会将范围设为 `1.x`，因为 Yarn 2+ 会转换该文件。

### Priority 4: Configuration files

Lower-priority config files that indicate a package manager:

| File              | Detected PM | Notes                                       |
| ----------------- | ----------- | ------------------------------------------- |
| `.pnpmfile.cjs`   | pnpm        | [pnpm hooks](https://pnpm.io/pnpmfile)      |
| `pnpmfile.cjs`    | pnpm        | Legacy format (pnpm v5.x)                   |
| `bunfig.toml`     | bun         | [Bun configuration](https://bun.sh/docs/pm) |
| `yarn.config.cjs` | yarn        | Yarn Berry (v2+) configuration              |

### Priority 5: Explicit default

If a caller provides a default package manager type (used internally by some code paths), that default is used with version `"latest"`.

Package-manager commands provide pnpm as the default, including outside a project, without prompting or creating a manifest. Without a caller-provided default, Rust detection returns an error when no manager is recognized.

如果项目检测未找到包管理器，`vp create` 和 `vp migrate` 可以使用下文介绍的共享 TypeScript 选择器。

## `vp create` 的包管理器选择

`vp create` 按以下顺序使用首个匹配的来源：

1. `VP_PACKAGE_MANAGER` 环境变量覆盖值（例如 `pnpm@10.6.1`）。
2. 现有 monorepo 中检测到的包管理器。
3. `--package-manager` 标志。
4. 在 monorepo 之外的当前目录或祖先目录中检测到的包管理器。
5. `npm_config_user_agent` 中第一个名称所标识的启动器（例如 `npm create vite-plus` 对应的 `npm`）。
6. 共享的交互式提示或非交互式默认值。

例如，即使父目录有一个独立的 pnpm 项目，这条命令也会选择 Bun。在已有的 pnpm monorepo 中，它会保留 pnpm。两种情况下，显式设置的 `VP_PACKAGE_MANAGER` 都具有更高优先级。

```bash
vp create vite:library --no-interactive --package-manager bun
```

共享选择器按 **pnpm、npm、Yarn、Bun** 的顺序优先选择第一个可用的管理器。未全局安装时，只有 `PATH` 中的管理器可用。全局安装还可以允许 Vite+ 下载管理器。如果没有可用的管理器，选择就会失败。

在交互模式下，提示会高亮首选管理器并禁用不可用的选项。在非交互模式下，选择器自动使用首选管理器。

如果非交互模式的默认管理器不存在或无法运行，`vp create` 会改用 npm 重试。只有自动选取的默认值才会触发重试。例如，如果传入了 `--package-manager pnpm` 而 pnpm 不可用，命令就会失败。

## Non-Mutating Resolution

Detection and download never rewrite `package.json`. A `devEngines.packageManager` range remains the source of truth, while lockfile, config, and default detection resolve a managed package manager for the current command without adding a manifest field.

Projects that require a deterministic declaration can pin it explicitly with `vp env pin <package-manager>@<version>`. Commands that modify dependencies, including `vp install` and `vp add`, require an existing `package.json` instead of creating one automatically.

## Version Resolution

| Detection method                              | Version used                                                                                    |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `packageManager` field                        | Exact version from field (e.g., `10.19.0`)                                                      |
| `devEngines.packageManager` (exact version)   | Exact version from field                                                                        |
| `devEngines.packageManager`（范围或省略） | 已配置注册表缓存中匹配的最高版本，否则使用该注册表中匹配的最新版本 |
| `devEngines.packageManager`（pnpm 范围） | 若 pnpm 会切换到 `pnpm-lock.yaml` 中锁定的版本，则使用该版本，否则同上一行 |
| 来自 Yarn 1 的 `yarn.lock` | 按范围 `1.x` 处理 |
| Lockfile/config detection                     | `"latest"`: resolved to latest stable version from npm registry                                 |
| Interactive selection                         | `"latest"`: resolved to latest stable version from npm registry                                 |

**Special cases**:

- **yarn ≥ 2.0.0**: Downloads from `@yarnpkg/cli-dist` instead of the `yarn` npm package, and extracts only `bin/yarn.js`. Every 2.x prerelease counts as Yarn 2 or later; see [the Yarn 2 boundary](#the-yarn-2-boundary).
- **bun**: Downloads platform-specific native binary from `@oven/bun-{os}-{arch}` (including musl variants for Alpine Linux)

<a id="registry-selection"></a>

### 注册表选择

对于托管包管理器的元数据和下载，`NpmConfig::load_for_package_manager()` 会读取选定的全局文件和用户文件（默认为 `~/.npmrc`）。`VP_PM_REGISTRY` 覆盖这些文件中的默认注册表。作用域注册表和凭据来自受信任的文件。

npm 可以将项目设置传给子进程。对于托管下载，Vite+ 会跳过项目和工作区的 `.npmrc` 文件，并忽略任意大小写形式的 `NPM_CONFIG_REGISTRY`。它只读取名称完全匹配的大写文件选择变量 `NPM_CONFIG_USERCONFIG` 和 `NPM_CONFIG_GLOBALCONFIG` 这两项 npm 环境设置。插值时也会排除 npm 配置变量。依赖请求仍使用通常的项目配置。

## Integrity Hashes

A `packageManager` field can carry an integrity hash: `yarn@4.17.1+sha512.ccbf…`. `corepack use` writes that suffix. Vite+ hashes the same artifact as Corepack, so one pin works under both tools.

| Package manager              | What the declared hash covers    | What Vite+ also verifies                                   |
| ---------------------------- | -------------------------------- | ---------------------------------------------------------- |
| Yarn 2 and later             | the extracted CLI, `bin/yarn.js` | —                                                          |
| npm, pnpm ≤ 11, Yarn Classic | the npm package tarball          | —                                                          |
| pnpm ≥ 12                    | the main `pnpm` tarball          | the platform package against the registry `dist.integrity` |
| bun                          | the main `bun` tarball           | the platform package against the registry `dist.integrity` |

全新安装 Bun 时，只有在需要验证声明的哈希时，Vite+ 才会下载主 `bun` tarball。它仍会安装特定平台的二进制文件，并根据注册表要求提供的 `dist.integrity` 验证该平台包。

Yarn 2 and later is the exception because Corepack installs Berry from a single file, `repo.yarnpkg.com/<version>/packages/yarnpkg-cli/bin/yarn.js`, and hashes that file. Vite+ downloads the `@yarnpkg/cli-dist` tarball instead, so it extracts `bin/yarn.js` and hashes that entry. The bytes are the same; only the basis differs. Vite+ hashed the tarball before, which made a pin written by `corepack use` fail (issue #2209).

That pin covers one file inside an otherwise unauthenticated archive, so Vite+ writes only that entry to disk. No other archive entry reaches the install directory, and an archive-controlled path or symlink cannot escape it.

### When Vite+ verifies a pin

Vite+ 在下载构件时计算哈希，并将验证通过的安装存储在 `<DATA>/package_manager/<name>/.cache-v1/<version>/p-<key>/` 下。`p-` 前缀标识项目固定的完整性值。该键是由固定值和完整注册表 URL（包括路径）生成的指纹。对于 pnpm 12+ 和 Bun，指纹同时涵盖主包和平台包的注册表。哈希不匹配时，命令会停止并报 `Hash mismatch for <name>@<version>` 错误，同时指出该哈希对应的构件。

如果默认 npm 注册表对应的缓存未命中，Vite+ 可以复用 npm、pnpm 11 及更早版本或 Yarn Classic 的完整 `.verified-v1` 安装。旧键是对安装时已验证的完整 `sha512.<hex>` 固定值计算 SHA-256 后得到的前 32 位十六进制数字。Vite+ 检查包名、版本、启动器和键。对于初始化程序内置了对应版本摘要的 pnpm，它会将完整固定值与内置摘要比较；对于其他发行版，则与官方版本的 `dist.integrity` 比较。仅凭项目固定值无法批准复用。

Vite+ 在包目录旁以原子方式写入 `verified.json`。该记录标识确认摘要的注册表。最初的下载可能来自镜像。后续使用时会在本地检查该记录和安装。原始文件保留在原处。例如，确认初始化程序的 pnpm 可用于常规操作后，旧键下会包含以下两个条目。

```text
package_manager/pnpm/.verified-v1/10.34.10/db62e5c0e86f69a77a0ba553ccc2f5ad/
├── pnpm/
└── verified.json
```

只有经过确认的旧版安装才会出现在 `vp env list` 中。初始化程序在确认之前仍可使用自己的 pnpm。如果确认失败或安装不完整，Vite+ 会执行常规下载和固定值检查。自定义注册表、原生平台包和 Yarn 2+ 跳过这项兼容性检查。

已完整安装且带键的目录绝不会被替换，因此命令在运行经过验证的安装时，该安装会保持稳定。

Vite+ 不会在每次执行命令时重新读取 CLI。这要求只有受信任的用户才能写入存放已验证安装的[数据目录](./directory-layout.md#category-mapping)。

An integrity failure stops the command that needs the package manager, including `vp run` and `vp exec`. Those commands otherwise continue when the managed package manager is missing, for example with no network or an unknown version. A swallowed integrity failure would surface later as "command not found".

<a id="installs-without-an-integrity-hash"></a>

### 未指定完整性哈希的安装

当项目未提供完整性哈希时，Vite+ 会根据注册表的 `dist.integrity` 验证下载内容。它将安装存储在 `<DATA>/package_manager/<name>/.cache-v1/<version>/r-<key>/` 下。`r-` 前缀标识使用注册表元数据验证的安装。该键标识提供可执行包的注册表，包括注册表路径。如果为 `@yarnpkg/cli-dist` 或原生平台包配置了作用域注册表，Vite+ 会使用对应的注册表。

没有完整性哈希的精确版本和范围只会复用注册表键匹配的完整 `r-` 安装。Vite+ 会忽略缺少注册表信息的旧版目录，并在首次使用时重新下载所选版本。`vp env clean` 和 `vp env uninstall` 可以移除旧版目录。

### The Yarn 2 boundary

Corepack splits Yarn at 2.0.0 and matches that range with `satisfiesWithPrereleases`, which drops the prerelease tag before it compares. Every 2.x prerelease is therefore a Berry version to Corepack. Vite+ compares the major number alone and agrees: `yarn@4.0.0-rc.53` resolves from `@yarnpkg/cli-dist`. A `>=2.0.0` semver range would exclude that version and send it to the Yarn Classic package, which never published it.

## Workspace and Monorepo Detection

Workspace detection determines `is_monorepo` based on:

- `pnpm-workspace.yaml` → monorepo (pnpm)
- `package.json` with `workspaces` field → monorepo (npm/yarn/bun)

The package manager type and monorepo status together drive:

- Which lockfile patterns to watch for cache invalidation
- Whether catalog support is available (pnpm, yarn, bun — not npm)
- How workspace filters (`--filter`) are translated

## Detection Signals Summary

### Per package manager

| Package Manager | Lockfiles               | Config Files                                           | Fields                                        |
| --------------- | ----------------------- | ------------------------------------------------------ | --------------------------------------------- |
| pnpm            | `pnpm-lock.yaml`        | `pnpm-workspace.yaml`, `.pnpmfile.cjs`, `pnpmfile.cjs` | `packageManager`, `devEngines.packageManager` |
| yarn            | `yarn.lock`             | `.yarnrc.yml`, `.yarnrc`, `yarn.config.cjs`            | `packageManager`, `devEngines.packageManager` |
| npm             | `package-lock.json`     | —                                                      | `packageManager`, `devEngines.packageManager` |
| bun             | `bun.lock`, `bun.lockb` | `bunfig.toml`                                          | `packageManager`, `devEngines.packageManager` |

### Cache invalidation (fingerprint ignores)

Each package manager has specific files that trigger cache invalidation when changed:

| Package Manager | Watched Files                                                                        |
| --------------- | ------------------------------------------------------------------------------------ |
| pnpm            | `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `.pnpmfile.cjs`, `pnpmfile.cjs`, `.pnp.cjs` |
| yarn            | `.yarnrc`, `.yarnrc.yml`, `yarn.config.cjs`, `yarn.lock`, `.yarn/**/*`, `.pnp.cjs`   |
| npm             | `package-lock.json`, `npm-shrinkwrap.json`                                           |
| bun             | `bun.lock`, `bun.lockb`, `bunfig.toml`                                               |
| All             | `**/package.json`, `.npmrc`                                                          |

## Implementation

### Rust (core detection)

- **File**: `crates/vp_pm_cli/src/package_manager.rs`
- **Function**: `get_package_manager_type_and_version()` — priority-ordered detection
- **函数**：`download_package_manager()` — 下载、验证并将安装存储在相应的完整性键或注册表键下
- **Function**: `ensure_package_manager_bin()` — resolve the executable, shared with the global shim
- **函数**：`resolve_install()` — 选择可执行包，并根据完整性哈希或注册表推导其安装目录
- **Enum**: `PackageManagerType` — `Pnpm`, `Yarn`, `Npm`, `Bun`
- **文件**：`crates/vp_pm_cli/src/local_cli.rs` — `is_available_for_local_cli()` 和 `provide_for_local_cli()` 检查可用性并提供所选管理器

### TypeScript (CLI integration)

- **File**: `packages/cli/src/utils/workspace.ts` — `detectWorkspace()` wraps NAPI binding
- **File**: `packages/cli/src/utils/prompts.ts` — `selectPackageManager()` for create/migrate prompts and the non-interactive default
- **文件**：`packages/cli/src/create/bin.ts` — 选择优先级和使用 npm 重试的条件
- **文件**：`packages/cli/src/create/utils.ts` — `detectLauncherPackageManager()` 读取启动器名称

### NAPI binding (bridge)

- **文件**：`packages/cli/binding/src/package_manager.rs` — 导出 `detectWorkspace()`、`getPackageManagerOverride()`、`availablePackageManagers()` 和 `downloadPackageManager()`（包括使用 npm 重试）

## Future Enhancements

### Multiple lockfile conflict resolution

Currently, if multiple lockfiles exist (e.g., both `pnpm-lock.yaml` and `package-lock.json`), the first one found in priority order wins silently. A future enhancement could warn about conflicting lockfiles and suggest cleanup.
