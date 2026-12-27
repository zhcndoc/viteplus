<script setup lang="ts">
import { nextTick, onMounted, onUnmounted } from 'vue';

function openTarget() {
  let target: HTMLElement | null;
  try {
    target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  } catch {
    return;
  }
  if (!target?.closest('details')) return;

  for (let details = target.closest('details'); details; details = details.parentElement?.closest('details') ?? null) {
    details.open = true;
  }

  // VitePress cannot measure a heading inside closed details. Correct the scroll after revealing it.
  requestAnimationFrame(() => {
    if (!target.isConnected) return;
    target.scrollIntoView({ block: 'start' });
  });
}

function onAnchorClick(event: MouseEvent) {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const link = event.target instanceof Element ? event.target.closest('a') : null;
  // Clicking the current hash again does not emit hashchange.
  if (link?.href === location.href) openTarget();
}

onMounted(async () => {
  window.addEventListener('hashchange', openTarget);
  document.addEventListener('click', onAnchorClick);
  await nextTick();
  openTarget();
});

onUnmounted(() => {
  window.removeEventListener('hashchange', openTarget);
  document.removeEventListener('click', onAnchorClick);
});
</script>

# Global CLI

Global CLI 是一个独立的 `vp` 二进制文件，用于机器级运行时和软件包管理。它包含 Vite+ 工具链，不要求预先安装 Node.js，也无需将 `vite-plus` 添加到项目中即可使用。

如果你希望通过一个命令在不同项目中执行以下任意组合的操作，请选择 Global CLI：

- 管理 Node.js 和软件包管理器版本
- 选择并下载软件包管理器
- 安装依赖并运行软件包二进制文件
- 运行 `package.json` 脚本和已缓存的工作区任务
- 使用 Vite+ 前端工具链，而无需在每个项目中固定其版本

安装 Global CLI 并不要求你采用项目本地软件包。如果你只需要运行时管理、软件包管理和任务运行器，也可以仅将其用于这些功能。

## 安装 {#install}

::: code-group

```bash [macOS / Linux]
curl -fsSL https://vite.plus | bash
```

```powershell [Windows]
irm https://vite.plus/ps1 | iex
```

:::

在 Windows 上，你也可以下载并运行 [`vp-setup.exe`](https://setup.viteplus.dev)。

macOS 和 Linux 的安装说明请参见 [Homebrew tap 指南](/guide/homebrew)。

如果防火墙限制出站连接，请参见[网络主机](#network-hosts)。

默认情况下，安装器使用 Vite+ 仓库的 [`.node-version`](https://github.com/voidzero-dev/vite-plus/blob/main/.node-version) 中固定的 Node.js 版本来安装 JavaScript 依赖。每个 Vite+ 发行版都会在构建时内嵌该版本。开发环境和 CI 使用同一个文件，由依赖升级工作流保持更新。CI 集成可通过 [`VP_SETUP_NODE_VERSION`](#vp-setup-node-version) 选择其他兼容版本。

安装后，打开一个新的 shell 并运行：

```bash
vp help
```

安装期间启用环境管理后，Vite+ 会为 Node.js 以及 npm、pnpm、Yarn 和 Bun shim 记录托管模式。运行 `vp env off` 以优先使用系统工具，或通过 `vp env off node` 或 `vp env off pm` 限定更改范围。

::: details 环境变量和选项

Vite+ 安装器（`vp-setup.exe`、`install.ps1` 和 `install.sh`）以及 CLI 会使用以下环境变量配置安装、运行时和子工具。

### 安装变量 {#installation-variables}

这些变量控制安装器脚本和独立的 Windows 安装器（`vp-setup.exe`）。

#### `VP_VERSION`

- **用途**：要安装的版本
- **默认值**：`latest`
- **CLI 等效选项**：`--version`
- **注意**：Vite+ 0.2.x 及更早版本不支持拆分目录布局。安装器始终会将这些版本放入单体根目录（`VP_HOME` 或 `~/.vite-plus`）。此规则也适用于全新机器。安装器会检查下载的二进制文件并打印通知。
- **示例**：

  ```bash
  # Unix
  curl -fsSL https://vite.plus | VP_VERSION=1.2.3 bash
  ```

  ```powershell
  # PowerShell
  $env:VP_VERSION = "1.2.3"; irm https://vite.plus/ps1 | iex
  ```

#### `VP_SETUP_NODE_VERSION`

- **Purpose**: Select the Node.js version used to install the global CLI's JavaScript dependencies. CI integrations such as [`setup-vp`](/guide/ci#node-js-during-installation) set this variable to reuse the project's runtime.
- **值**：确切版本、版本范围或别名，例如 `22.23.1`、`22`、`^22.18.0`、`lts` 或 `latest`。安装器会将其解析为一个确切版本。
- **默认值**：未设置或为空。在系统优先模式下，[Homebrew 设置流程](/guide/homebrew#first-use)优先使用兼容的系统 Node.js。其他情况下，安装器使用内嵌版本。项目文件、`VP_NODE_VERSION`、会话覆盖设置和用户级默认值都不会影响此选择。
- **兼容性**：解析后的版本必须同时满足全局 CLI 和固定版本 `pnpm` 的 Node.js 要求。否则安装器会使用嵌入的默认版本。值无效或无法解析时会报错。
- **作用范围**：仅用于初次安装依赖。此变量不会设置项目固定版本、会话覆盖或全局默认值。[`vp upgrade`](/guide/upgrade#global-vp) 不使用此变量。

#### `VP_SETUP_NODE_VERSION_FILE`

- **用途**：供需要获取 `VP_SETUP_NODE_VERSION` 所解析确切版本的集成使用的可选输出文件。
- **内容**：成功安装依赖后写入解析出的版本，例如 `22.23.1`。如果安装时因兼容性要求改用嵌入的默认版本，文件仍会包含所请求版本解析出的值。
- **默认值**：未设置（不写入文件）。如果 `VP_SETUP_NODE_VERSION` 未设置或为空，或跳过依赖安装，安装器也不会写入文件。

`setup-vp` 会自动管理此文件。请使用它的 Node.js 输入配置 CI 作业。

#### `VP_SETUP_SKIP_INSTALL_LOCKFILE`

安装全局 CLI 或运行 `vp upgrade` 时遇到 lockfile 错误，可将此变量设为 `1` 进行恢复。未设置、为空或其他值时，仍会启用已发布的安装 lockfile。

安装器会打印警告，并在解析依赖时不读取或恢复安装 lockfile。请求安装的 CLI 版本仍保持固定，但其依赖版本可能与发行版 lockfile 不同。registry、认证和代理设置仍会生效。此选项不影响 `vp install` 等项目安装。

```bash
# Retry installation without the bundled lockfile.
curl -fsSL https://vite.plus | VP_SETUP_SKIP_INSTALL_LOCKFILE=1 bash

# Or retry an upgrade, including the currently installed version.
VP_SETUP_SKIP_INSTALL_LOCKFILE=1 vp upgrade --force
```

```powershell
$env:VP_SETUP_SKIP_INSTALL_LOCKFILE = "1"
try {
  irm https://vite.plus/ps1 | iex
} finally {
  Remove-Item Env:VP_SETUP_SKIP_INSTALL_LOCKFILE
}
```

请仅临时使用此覆盖。取消设置后，后续安装和升级会恢复使用已发布的 lockfile。若要使用 lockfile 重新安装受影响的版本，请取消设置此变量，然后运行 `vp upgrade <version> --force`。

#### `VP_HOME`

- **用途**：单根目录布局的可选固定路径。将其设置为绝对路径。之后，Vite+ 会将 bin、data、cache、config 和 state 放在该目录下。已安装的 CLI 也会读取相同的变量。参见[环境](/guide/env)。
- **默认值**：未设置。Vite+ 会在 Unix 上复用 `~/.vite-plus` 中的现有安装，或在 Windows 上复用 `%USERPROFILE%\.vite-plus` 中的现有安装。该目录必须包含一个 `current` 链接。否则，全新安装会使用下方所示的拆分平台布局。
- **示例**：

  ```bash
  # Unix
  curl -fsSL https://vite.plus | VP_HOME=/opt/vite-plus bash
  ```

  ```powershell
  # PowerShell
  $env:VP_HOME = "D:\vite-plus"; irm https://vite.plus/ps1 | iex
  ```

全新拆分目录布局的安装使用以下默认值：

| 目录      | macOS 和 Linux             | Windows                          |
| --------- | -------------------------- | -------------------------------- |
| 数据      | `~/.local/share/vite-plus` | `%LOCALAPPDATA%\vite-plus\data`  |
| 二进制文件 | `<DATA>/bin`               | `%LOCALAPPDATA%\vite-plus\bin`   |
| 缓存      | `~/.cache/vite-plus`       | `%LOCALAPPDATA%\vite-plus\cache` |
| 配置      | `~/.config/vite-plus`      | `%APPDATA%\vite-plus`            |
| 状态      | `~/.local/state/vite-plus` | `%LOCALAPPDATA%\vite-plus\state` |

在 macOS 和 Linux 上，绝对路径的 `XDG_DATA_HOME`、`XDG_CACHE_HOME`、`XDG_CONFIG_HOME` 和 `XDG_STATE_HOME` 值会覆盖对应的基础目录。二进制文件目录跟随数据目录。

低优先级的托管 shim 位于 `<DATA>/fallback-bin`，其中 `<DATA>` 是解析后的数据目录。

#### `VP_BIN_DIR` / `VP_DATA_DIR` / `VP_CACHE_DIR`

- **用途**：用于必须固定拆分安装的集成的内部绝对目录覆盖设置。将三个变量一起设置。安装器会拒绝不完整的变量组。当设置了 `VP_HOME` 或复用现有的 `~/.vite-plus` 安装时，Vite+ 会忽略该变量组。
- **默认值**：未设置（XDG／平台默认值）
- **持久化**：生成的环境文件不会导出这些变量。使用它们的集成必须为每个 Vite+ 进程提供完整的变量组。
- **示例**：

  ```bash
  export VP_DATA_DIR=$HOME/vite-plus-data
  export VP_BIN_DIR=$VP_DATA_DIR/bin
  export VP_CACHE_DIR=$HOME/.cache/vite-plus
  curl -fsSL https://vite.plus | bash
  ```

#### `VP_PM_REGISTRY`

设置 `VP_PM_REGISTRY` 可选择 Vite+ 解析和下载 npm、pnpm、Yarn 和 Bun 时使用的默认注册表。项目依赖仍沿用原有的注册表设置。

```bash
VP_PM_REGISTRY=https://npm.corp.example/ vp env install pnpm@10.0.0
```

Vite+ 会依次检查 `VP_PM_REGISTRY`、用户级 `.npmrc` 和选定的全局 npm 配置。默认值为 `https://registry.npmjs.org`。可信文件中为特定作用域指定的注册表在该作用域内优先。

npm 可以将项目注册表传给子进程。对于受管理的下载，Vite+ 会忽略项目及工作区的 `.npmrc` 文件和所有大小写形式的 `NPM_CONFIG_REGISTRY`，即使由你自行设置也一样。

设置 `NPM_CONFIG_USERCONFIG` 可选择 `~/.npmrc` 之外的用户配置文件。Vite+ 也会读取通过 `NPM_CONFIG_GLOBALCONFIG` 或用户配置文件中的 `globalconfig` 指定的全局文件。请严格使用大写变量名。相对路径从启动 Vite+ 的目录解析。在 CI 中，请使用指向检出目录之外的可信文件的绝对路径。

Vite+ 支持按注册表设置的 `_authToken`、`_auth` 或 `username`/`_password` 凭据。请将密钥保存在 `NPM_TOKEN` 等环境变量中，并从用户级 `.npmrc` 中引用。对于受管理的下载，Vite+ 会跳过所有大小写形式的 `npm_config_*` 变量展开。

```ini
registry=https://npm.corp.example/repository/npm/
//npm.corp.example/repository/npm/:_authToken=${NPM_TOKEN}
```

#### `NPM_CONFIG_REGISTRY`

- **用途**：Vite+ 安装器和 npm 依赖所用的自定义 npm 注册表 URL
- **默认值**：`https://registry.npmjs.org`
- **CLI 等效选项**：`--registry`
- **升级**：`vp upgrade` 使用此注册表获取 CLI 和安装器固定的 pnpm。显式传入的 `--registry` 优先。
- **受管理的包管理器**：这些下载使用 [`VP_PM_REGISTRY`](#vp-pm-registry) 或用户级 `.npmrc`。
- **示例**：
  ```bash
  curl -fsSL https://vite.plus | NPM_CONFIG_REGISTRY=https://registry.npmmirror.com bash
  ```

#### `VP_LEGACY_INSTALLER_URL`

- **用途**：供无法自行完成设置的旧版二进制文件使用的回退脚本 URL。仅当安装器目录中缺少对应的旧版脚本时，安装器才会使用该 URL。
- **默认值**：macOS 和 Linux 上为 `https://viteplus.dev/install-legacy.sh`，Windows 上为 `https://viteplus.dev/install-legacy.ps1`。
- **示例**：
  ```bash
  VP_LEGACY_INSTALLER_URL=file:///opt/vite-plus/install-legacy.sh bash ./install.sh
  ```

#### `VP_NODE_MANAGER`

- **用途**：控制安装期间的 Node.js 版本管理器设置
- **值**：`yes` 或 `no`
- **默认值**：自动检测
- **CLI 等效选项**：`--no-node-manager`（反向选项）
- **示例**：
  ```bash
  # 在 CI 中跳过 Node.js 管理器设置
  curl -fsSL https://vite.plus | VP_NODE_MANAGER=no bash
  ```

#### `VP_PM_MANAGER`

- **用途**：设置 npm、pnpm、Yarn 和 Bun 四个软件包管理器系列的管理偏好
- **值**：`yes` 使用 Vite+ 管理；`no` 优先使用系统工具；系统工具不可用时使用托管工具作为后备
- **默认值**：未设置。安装器对 Node.js 和软件包管理器的组合选择仍作为默认值。对于脚本安装器，仅设置 `VP_NODE_MANAGER` 会保留现有的软件包管理器偏好。

#### `VP_NPM_MANAGER` / `VP_PNPM_MANAGER` / `VP_YARN_MANAGER` / `VP_BUN_MANAGER`

- **用途**：设置单个软件包管理器系列的管理偏好。每个变量都会覆盖该系列的 `VP_PM_MANAGER` 设置
- **值**：`yes` 或 `no`，含义与 `VP_PM_MANAGER` 相同
- **默认值**：未设置（使用 `VP_PM_MANAGER`，然后使用安装器的组合选择，或保留现有偏好）
- **示例**：

  ```bash
  # 保留系统 Node.js 和软件包管理器，但让 Vite+ 管理 pnpm。
  curl -fsSL https://vite.plus | VP_NODE_MANAGER=no VP_PM_MANAGER=no VP_PNPM_MANAGER=yes bash
  ```

这些管理变量是安装选项，会保存到 Vite+ 的配置中。交互式提示仍会同时控制 Node.js 和软件包管理器；显式的软件包管理器变量会覆盖该组合选择。独立的 `vp-setup` 安装器会将其现有的组合选项作为两个变量在交互式和静默安装中的默认值。就地升级会保留已保存的选择。无法识别的值会被忽略。这些变量选择的是管理行为，而不是软件包管理器版本，并且不会阻止安装器创建 shim。通过旧版安装器安装的旧版本会保留其原有行为。

#### `VP_PR_VERSION`

- **用途**：从拉取请求或提交 SHA 安装预览构建版本
- **值**：PR 编号或提交 SHA
- **默认值**：无
- **详情**：[Global `vp` 预览版](/guide/upgrade#global-vp-preview)

#### 开发变量 {#development-variables}

开发 Vite+ 本身时，使用 `VP_LOCAL_TGZ` 和 `VP_LOCAL_BINARY` 提供本地的 `vite-plus.tgz` 及 `vp` 二进制文件。在不能访问公共互联网的生产环境中安装时，请[使用私有镜像](#install-from-private-mirrors)。

### 运行时变量 {#runtime-variables}

这些变量用于配置已安装的 Vite+ CLI。`VP_HOME`（上文所述）在运行时同样适用。

#### `VP_NODE_DIST_MIRROR`

- **用途**：Node.js 分发镜像 URL
- **默认值**：macOS、Windows 和基于 glibc 的 Linux 上为 `https://nodejs.org/dist`，基于 musl 的 Linux 上为 `https://unofficial-builds.nodejs.org/download/release`。
- **详情**：[自定义 Node.js 镜像](/guide/env#custom-node-js-mirror)

#### `VP_NODE_VERSION`

- **用途**：覆盖 Node.js 版本
- **默认值**：无（自动检测）
- **作用范围**：运行时命令。安装器安装依赖时，请使用 [`VP_SETUP_NODE_VERSION`](#vp-setup-node-version)。
- **示例**：
  ```bash
  # 使用指定的 Node.js 版本运行命令
  VP_NODE_VERSION=22 vp env exec node -v
  ```

#### `VP_PACKAGE_MANAGER`

- **用途**：覆盖所选的软件包管理器和版本
- **默认值**：无（从项目或全局默认值解析）
- **格式**：`npm|pnpm|yarn|bun@<version>`
- **示例**：
  ```bash
  VP_PACKAGE_MANAGER=pnpm@10.18.0 vp install
  ```

#### `VP_USE_PROJECT_VITE`

- **用途**：允许 `vp dev`、`vp build` 和 `vp preview` 运行覆盖捆绑版本的上游 Vite
- **值**：`1`
- **默认值**：无（这些命令会拒绝使用上游 Vite）
- **详情**：[使用上游 Vite 测试](/guide/ci#testing-with-upstream-vite)

#### `VP_NODE_SKIP_SIGNATURE_VERIFY`

- **用途**：跳过 Node.js 下载文件的 PGP 签名验证
- **值**：任意非空值
- **默认值**：无（启用验证）
- **详情**：[Node.js 签名验证](/guide/env#node-js-signature-verification)

#### `VP_DOWNLOAD_TIMEOUT`

- **用途**：大型下载（例如 Node.js 运行时和软件包管理器 tarball）的每次请求超时时间，单位为秒
- **值**：正整数，最大为 `86400`（24 小时）；无效值会被忽略并显示警告
- **默认值**：`600`（10 分钟）
- **示例**：
  ```bash
  # 在网速较慢的连接上，允许每次下载最多持续 30 分钟
  VP_DOWNLOAD_TIMEOUT=1800 vp env install 22
  ```

#### `VP_SHELL`

- **用途**：指定当前 shell
- **默认值**：自动检测
- **示例**：
  ```bash
  VP_SHELL=bash vp env print
  ```

#### `VP_BYPASS`

- **用途**：绕过 Vite+ shim 并使用系统工具
- **值**：设置此变量即可启用绕过模式，即使值为空字符串也可以。其值是采用 `PATH` 格式的目录列表，搜索时会排除这些附加目录。Vite+ 的二进制文件目录和 Shim 会自动跳过。`PATH` 上的另一个版本管理器没有选中版本时，可能会再次运行 Vite+ Shim。此时 Shim 会跳过该管理器，或失败并指出要排除的目录。
- **默认值**：未设置
- **示例**：
  ```bash
  # Find a system Node.js on PATH, excluding /usr/local/bin.
  VP_BYPASS=/usr/local/bin node -v
  ```

#### 内部变量 {#internal-variables}

Vite+ 会在 shim 分派和 shell 集成期间设置其他 `VP_*` 变量（递归保护、活动版本记录、包装器标志）；不要手动设置这些变量。

### 子进程变量 {#child-process-variables}

Vite+ 会为它启动的工具设置以下变量。

#### `VP_USER_AGENT`

`vp`、`vpr` 和 `vpx` 会为子进程将 `VP_USER_AGENT` 设为 `vp/<version>`。版本号来自实际运行命令的 CLI，即使全局 CLI 将命令委派给项目本地的 `vite-plus` 也一样。

只有 `vp create` 会为其模板和生成器追加 `command/create`。例如，`vp create vue` 会通过内部的 `dlx` 调用将 `vp/<version> command/create` 传给初始化程序。直接运行 `vp dlx create-vue` 则只传递 `vp/<version>`。

按空格拆分该值。读取第一个字段获取 CLI 版本，将 `command/create` 作为完整字段匹配，并忽略未知字段。

包管理器可以替换 `npm_config_user_agent` 而不影响 `VP_USER_AGENT`。`node`、`npm` 和 `npx` 等工具 shim 会保留继承的值，不会自行创建。

### TLS／CA 配置 {#tlsca-configuration}

关于 `vp` 在各平台使用的信任存储，参见 [TLS 和 CA 证书](/guide/tls)。

#### `NODE_EXTRA_CA_CERTS`

- **用途**：附加 CA 证书的 PEM 证书包路径。在所有平台上，`vp` 都会同时信任这些证书和系统信任存储。Node.js 会将它们添加到自己的默认 CA 列表中。若要在 Node.js 自带的根证书之外同时信任系统 CA，请使用 `--use-system-ca` 或设置 `NODE_USE_SYSTEM_CA=1`
- **默认值**：无
- **示例**：
  ```bash
  export NODE_EXTRA_CA_CERTS=/path/to/custom-ca.pem
  ```

#### `SSL_CERT_FILE` / `SSL_CERT_DIR`

- **用途**：`SSL_CERT_FILE` 是 CA 证书的 PEM 证书包路径，`SSL_CERT_DIR` 是以 `:` 分隔的证书目录列表。在 Windows 和 macOS 上，`vp` 同时信任 `SSL_CERT_FILE` 中的证书和系统信任存储，并忽略 `SSL_CERT_DIR`。在 Linux 上，这两个变量会替换系统信任存储，与 OpenSSL 和 curl 一致
- **默认值**：系统信任存储

#### `VP_INSECURE_TLS`

- **用途**：禁用 HTTPS 证书验证
- **取值**：`1`、`true`、`yes` 或 `on`（不区分大小写）。其他值会保持验证开启
- **默认值**：无（启用验证）
- **警告**：仅用于诊断的应急选项；不要在生产环境中使用
- **示例**：
  ```bash
  VP_INSECURE_TLS=1 vp env install 22
  ```

### 日志和调试 {#logging-and-debugging}

#### `VP_LOG`

- **用途**：`tracing_subscriber` 的日志过滤字符串
- **默认值**：无
- **示例**：
  ```bash
  VP_LOG=debug vp dev
  VP_LOG=vt=trace vp build
  ```

#### `VP_DEBUG_SHIM`

- **用途**：启用 shim 分派的调试输出
- **值**：任意非空值
- **默认值**：无
- **示例**：
  ```bash
  VP_DEBUG_SHIM=1 node -v
  ```

### 标准环境变量 {#standard-environment-variables}

Vite+ 还遵循以下标准环境变量：

#### Nushell and XDG directories

If you customize `XDG_DATA_HOME` or `XDG_CONFIG_HOME`, set them **before starting Nushell**, through your terminal application, operating system, or parent shell. This is a [Nushell startup requirement](https://www.nushell.sh/book/configuration.html#changing-default-directories); setting them only in `config.nu` or `env.nu` does not configure the running session's startup directories.

Assignments in those files still affect child processes. The Vite+ installer starts a child Nushell to locate its vendor autoload directory, so it can write `vite-plus.nu` to a directory that normal new sessions do not read. Installation can succeed while `vp` remains unavailable in those sessions.

If this happens, open your Nushell configuration with `config nu` and add a `source` line pointing to the installed Vite+ `env.nu` file. For a default fresh macOS or Linux installation without a custom `XDG_CONFIG_HOME`, use:

```nu
source ~/.config/vite-plus/env.nu
```

For a custom `XDG_CONFIG_HOME`, use the absolute path to `<XDG_CONFIG_HOME>/vite-plus/env.nu` as resolved during installation. For an installation under `VP_HOME` or an existing `~/.vite-plus` installation, use `<VP_HOME>/env.nu` or `~/.vite-plus/env.nu` instead. Replace placeholders with actual paths and quote paths containing spaces. Open a new Nushell session and run `vp help` to verify the configuration.

#### Nushell 版本 {#nushell-version}

请使用 Nushell 0.112.1 或更高版本。在 Nushell 中，自定义命令或别名可以与内置命令同名，例如 `def update []`。Nushell 会在读取自身配置后再读取 Vite+ 的 `env.nu`。因此，`env.nu` 必须使用 [ `%` sigil](https://www.nushell.sh/lang-guide/chapters/custom_commands.html#calling-custom-commands) 调用内置命令，该语法由 Nushell 0.112.1 引入。

`vp env setup` checks the `nu` on `PATH`. With an earlier Nushell, it writes `env.nu` without the sigil. That `env.nu` still works, but a custom command with the name of a built-in command can stop Nushell at startup with `nu::parser::extra_positional` or a similar parse error. After you upgrade Nushell, run `vp env setup` again.

If you have more than one Nushell installation, make sure that the `nu` on `PATH` during `vp env setup` is the Nushell that you start. A Nushell earlier than 0.112.1 cannot parse an `env.nu` that `vp env setup` wrote for a later version.

#### `CI`

- **用途**：表示正在 CI 环境中运行
- **效果**：为安装器启用静默模式（`--yes`）

#### `NO_COLOR`

- **用途**：禁用彩色输出
- **效果**：禁用 ANSI 颜色代码

#### `HOME` / `USERPROFILE`

- **用途**：用户主目录
- **效果**：作为现有安装探测（`~/.vite-plus`）和拆分平台默认路径的基础目录

### 优先级 {#precedence}

1. CLI 标志（最高优先级）
2. 环境变量
3. 默认值（最低优先级）

例如，`VP_VERSION=1.0.0 vp-setup.exe --version 2.0.0` 会安装 2.0.0 版本。

:::

### 从私有镜像安装 {#install-from-private-mirrors}

在无法访问公共互联网的环境中安装全局 CLI，需要私有 npm 注册表和 Node.js 镜像的 URL。在 Windows 上使用 `install.ps1` 或 `vp-setup.exe` 的本地副本，在 macOS 和 Linux 上使用 `install.sh` 的本地副本。

在 Windows 上，请将 `VP_VERSION` 设为注册表中确切的 Vite+ 版本，并将示例 URL 替换为你的镜像 URL。

```powershell
$env:VP_VERSION = "<vite-plus-version>"
$env:NPM_CONFIG_REGISTRY = "https://npm.corp.example/"
$env:VP_NODE_DIST_MIRROR = "https://artifacts.corp.example/nodejs/dist"
.\install.ps1
```

::: details 镜像需要哪些文件？

- **npm 注册表**（`NPM_CONFIG_REGISTRY`）。安装器会读取适用于当前平台的全局 CLI 包，例如 Windows x64 的 `@voidzero-dev/vite-plus-cli-win32-x64-msvc`。注册表必须保留已发布的 `dist.integrity` 和 `dist.attestations.provenance.predicateType` 字段，并通过本机可访问的 URL 提供 tar 包。引导脚本必须能在不使用 `.npmrc` 凭据的情况下读取此包。注册表还必须提供安装器固定的 pnpm，以及全局 CLI 包的 `vp-install-lock.yaml` 中适用于当前平台的依赖。
- **Node.js 镜像**（`VP_NODE_DIST_MIRROR`）。安装器要求沿用 Node.js 的发行目录布局，包括 `index.json`、适用于当前平台的归档文件以及校验和文件。全局 CLI 包中的 `vpNodeVersion` 字段指定默认 Node.js 版本。参见[自定义 Node.js 镜像](/guide/env#custom-node-js-mirror)。

也可以在计划安装版本的[发行版归档](https://github.com/voidzero-dev/vite-plus/releases)中，在 `vp` 二进制文件旁找到 `vp-install-lock.yaml`。请在同一发行标签下查看 `crates/vp_pm_cli/src/package_manager/bootstrap.rs` 中的 `PINNED_PNPM_VERSION`，确定镜像必须提供的 pnpm 版本。

:::

开发用变量 `VP_LOCAL_TGZ` 和 `VP_LOCAL_BINARY` 只提供本地构建。设置过程仍需要 Node.js、pnpm 及 CLI 的依赖。

如果只在项目中需要 CLI，可以[从私有注册表安装 `vite-plus`](/guide/ci#offline-ci-with-a-private-registry)。

### Homebrew

[官方 Homebrew tap](/guide/homebrew) 安装的是原生 CLI。首次运行时，设置流程会在数据目录中安装匹配的 JavaScript 依赖，并配置 Shell、shim 和环境管理偏好。设置状态保存在你的目录中，不会写入 Homebrew 前缀目录。

只要已安装的二进制文件没有变化，后续命令就会复用该设置。当 Homebrew 替换版本时，生成的 shim 会跟随 Homebrew 对外提供的 `vp` 入口。替换期间，设置会保留已保存的管理偏好。

若要在首次运行时优先使用现有的 Node.js 和包管理器，请使用：

```bash
VP_NODE_MANAGER=no VP_PM_MANAGER=no vp help
```

也可以在安装 CLI 依赖前运行 `vp env off` 或 `vp env on`。当 Node.js 处于系统优先模式时，`vp --version` 和 `vp -V` 会跳过设置。

该模式下，[Homebrew 设置流程](/guide/homebrew#first-use)使用兼容的系统 Node.js 运行固定的 pnpm。如果不可用，则使用发行版固定的 Node.js。其他命令仍可下载缺失的运行时或项目依赖。

使用 Homebrew [升级](/guide/upgrade#homebrew)或[移除](/guide/implode#homebrew)其管理的软件包。

`vp env doctor` 会识别 Homebrew 来源、formula 名称和二进制文件路径，并分别检查 `vp` 命令和 `PATH` 中的用户 shim 目录。如果只有 shim 目录缺失，请按照其 shell 设置说明启用 shim。

registry 配置和迁移说明请参见[官方 tap 指南](/guide/homebrew)。

## 网络主机 {#network-hosts}

在 Linux 上，可以从联网的机器复制 `install.sh`，然后运行 `bash ./install.sh`。使用 npm 或 pnpm 和公共注册表软件包安装稳定版时，请允许到 npm 注册表及当前平台 Node.js 主机的出站 HTTPS 连接。

### 设置和日常使用 {#setup-and-everyday-use}

| 默认主机 | 使用场景 | 覆盖方式 |
| --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `registry.npmjs.org` | 设置过程和 `vp upgrade` 会获取 CLI、pnpm 及依赖。`vp install`、`vp dlx` 和 `vp create` 可以获取 npm 包。 | [`NPM_CONFIG_REGISTRY`](#npm-config-registry) |
| `registry.npmjs.org` | Vite+ 解析和下载受管理的包管理器。 | [`VP_PM_REGISTRY`](#vp-pm-registry) 或用户级 `.npmrc` |
| macOS、Windows 和基于 glibc 的 Linux 使用 `nodejs.org`。基于 musl 的 Linux（例如 Alpine）使用 `unofficial-builds.nodejs.org`。 | 设置过程和 `vp env` 会解析 `lts` 等版本并下载 Node.js。 | [`VP_NODE_DIST_MIRROR`](#vp-node-dist-mirror) |

`vp env list-remote` 列出 Node.js 和包管理器的版本。使用 `vp env list-remote node` 可只查询 Node.js 索引。[Node.js 签名验证](/guide/env#node-js-signature-verification)使用内置密钥，无须访问密钥服务器。

即使所有工具都已安装，交互式 `vp` 命令仍可能向 npm 检查更新。Vite+ 会将结果缓存 24 小时。设置 `VP_NO_UPDATE_CHECK=1` 可关闭[自动更新检查](/guide/upgrade#automatic-update-checks)。

### 特定功能所需的主机 {#hosts-for-specific-features}

| 功能 | 额外主机 | 使用场景 |
| -------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 单行安装命令 | `vite.plus`、`viteplus.dev` | `vite.plus` 重定向至 `viteplus.dev` 上的 `install.sh` 或 `install.ps1`。使用本地副本可以跳过此次下载。旧版二进制文件还可能需要[旧版安装器](#vp-legacy-installer-url)。 |
| Windows 独立安装器 | `setup.viteplus.dev`、`github.com`、`release-assets.githubusercontent.com` | 设置页面链接到 GitHub Releases，后者会重定向到资源主机。也可以从联网的机器复制可执行文件。 |
| 稳定版 [Homebrew tap](/guide/homebrew) | `github.com`、`release-assets.githubusercontent.com` | Homebrew 在安装或升级时获取 tap 和发行版归档。设置 CLI 需要 npm 注册表，可能还需要 Node.js 主机。 |
| [预览构建](#vp-pr-version) | `registry-bridge.viteplus.dev` | 该桥接服务提供预览包。其他依赖仍可来自 `registry.npmjs.org`。 |
| `vp create` 使用的 GitHub 模板 | `github.com`、`codeload.github.com` | 对于 `vite:library` 等模板，`degit` 会在 GitHub 上解析修订版，从 codeload 下载归档文件。 |
| `vp create` 使用的 GitLab 模板 | `gitlab.com` | `degit` 解析修订版并下载模板。 |
| Yarn 项目 | `registry.yarnpkg.com` | Yarn 默认从这里获取项目依赖。在现代版 Yarn 中，可在 `.yarnrc.yml` 中设置 [`npmRegistryServer`](https://yarnpkg.com/configuration/yarnrc#npmRegistryServer) 来更改。 |

项目依赖、生成器和任务可以访问其他主机。生成器可以调用 `api.github.com`。Vite+ 通过 `--skip-requests` 为[工作区 Bingo 生成器](/guide/create#run-a-generator)禁用这些查询。参见[哪些命令可能访问网络](/guide/ci#which-commands-can-use-the-network)。

对于无法访问公共互联网的机器，请参见[从私有镜像安装](#install-from-private-mirrors)。

## 不使用本地软件包 {#use-it-without-a-local-package}

全局安装足以支持运行时、软件包管理器和任务运行器工作流：

```bash
vp env pin lts       # 为此项目固定并安装 Node.js
vp install           # 使用项目声明的软件包管理器
vp run build         # 运行 package.json 脚本或配置的任务
vp dlx create-vite   # 下载并运行软件包二进制文件
```

运行现有的 `package.json` 脚本不需要本地 `vite-plus` 依赖。当你希望将前端工具链版本记录在项目的清单和锁文件中时，再添加[项目本地 CLI](/guide/local-cli)。

## 从其他目录运行命令 {#run-a-command-in-another-directory}

使用 `vp -C <dir> <command>` 从其他工作目录运行任意 `vp` 命令。有关示例和详细信息，请参阅[使用 `-C` 指定软件包](/guide/monorepo#targeting-a-package-with-c)。

## 同时使用两个 CLI {#use-both-clis-together}

Global CLI 和项目本地的 `vite-plus` 软件包可以协同工作。你继续使用同一个 `vp` 命令，同时每个项目都可以选择自己的工具链版本。

对于 `vp dev`、`vp build`、`vp test` 和 `vp run` 等开发命令，Global CLI 会在项目已安装相应版本时委托给项目版本：

| 当前项目                         | `vp` 使用的工具链                 |
| ----------------------------------- | --------------------------------- |
| 本地已安装 `vite-plus`           | 项目已安装的工具链                |
| 未安装 `vite-plus`               | 全局安装的工具链                  |

在 monorepo 中，本地安装可以在工作区根目录共享。无需在每个软件包中单独安装 `vite-plus`。

例如，如果项目安装了 Vite+ A 版本，而全局安装是 B 版本，`vp build` 会使用 A 版本的工具链。升级全局安装不会改变该项目已安装的工具链。

`vp install` 和 `vp add` 等软件包管理器命令使用 Global CLI。`vp env`、`vp upgrade` 和 `vp implode` 等用于管理环境或全局安装的命令也始终使用 Global CLI，不受项目版本影响。

要查看当前项目选择了哪个工具链，请运行 `vp toolchain`。使用 `vp toolchain --global` 检查全局安装。

## 后续步骤 {#next-steps}

- [环境](/guide/env)介绍 Node.js 和软件包管理器的选择、固定、shim 以及托管安装。
- [软件包管理](/guide/package-management/)介绍 pnpm、npm、Yarn 和 Bun 工作流。
- [运行](/guide/run)介绍软件包脚本和已缓存的工作区任务。
- [升级 Vite+](/guide/upgrade)解释 Global CLI 的升级方式。有关项目本地升级，请参阅[更新 Vite+](/guide/upgrade-project)。
- [移除 Vite+](/guide/implode)会移除全局二进制文件及其托管数据。

::: details 平台支持

预构建二进制文件适用于：

- 使用 glibc 的 Linux x64 和 arm64
- Windows x64 和 arm64
- macOS x64 和 arm64
- 使用 musl 的 Linux x64 和 arm64

如果你的平台没有可用的预构建二进制文件，安装会失败并显示错误。在 Alpine Linux 上，使用托管的[非官方 Node.js 构建版本](https://unofficial-builds.nodejs.org/)前，请先安装 `libstdc++`：

```sh
apk add libstdc++
```

:::
