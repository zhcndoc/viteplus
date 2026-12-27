# 全局软件包 {#global-packages}

全局软件包操作需要[全局 CLI](/guide/global-cli)。使用 `-g` 可独立于项目依赖管理工具：

```bash
vp install -g typescript
vp install -g --node 22 typescript
vp uninstall -g typescript
vp update -g
vp list -g
vp outdated -g
```

## Storage, Node.js, and npm

Vite+ 将全局软件包存储在解析后的数据目录下的 `packages/` 中，而不是底层包管理器的全局安装目录。

全局包不属于任何项目，因此 Vite+ 会忽略当前项目声明的 Node.js 和 npm 版本。`vp install -g`、`vp add -g`、`vp update -g` 和 `vp outdated -g` 按以下优先级选择 Node.js 版本：

1. `--node`，只有 `install` 和 `add` 接受该选项
2. 通过 `vp env use` 设置的版本
3. 用 `vp env default` 设置的版本，`system` 除外
4. 最新的 LTS 版本

这些命令通过 npm 查找和安装软件包，按以下优先级选择 npm 版本：

1. 通过 `vp env use` 设置的版本，例如 `vp env use npm@11`
2. 通过 `vp env default` 设置的版本，例如 `vp env default npm@12`
3. 选中的 Node.js 自带的版本

执行 `vp env off` 后，这两套优先级仍然适用。全局包绝不会使用 `PATH` 上的 Node.js 或 npm。

npm 12 不支持 Node.js 18。要在旧版 Node.js 上安装软件包，请选择支持该版本的 npm：

```bash
VP_NPM_VERSION=10 vp install -g --node 18 some-pkg
```

`vp link` 使用包管理器的原生链接，不会修改 Vite+ 的全局软件包存储区，这些链接也不会显示在 `vp list -g` 中。

## 重新安装软件包 {#reinstalling-packages}

再次运行 `vp install -g` 或 `vp add -g` 时，Vite+ 会向注册表查询包名、标签或范围所选中的版本。对于 `typescript@5.7.3` 之类的确切版本，则无须查询注册表即可与已安装的版本比较。

如果注册表、软件包版本、Node.js 版本和脚本设置（包括 `--ignore-scripts`）均匹配，Vite+ 会保留已安装的依赖并跳过生命周期脚本。它仍会记录你最新指定的版本要求，供 `vp update -g` 使用。

如果通过 `before` 或 `min-release-age` 设置了发布时间限制，或开启了 `engine-strict`，Vite+ 就会在每次安装时运行 npm。这样即便指定确切版本，npm 也能执行这些设置。11.10 之前的 npm 会忽略 `min-release-age`。

Vite+ 总会重新安装本地包。如果 npm [阻止了包的安装脚本](#install-scripts)，或缺少命令、shim 或当前平台上可识别的原生包，它也会重新尝试从注册表安装。缺少脚本设置的旧安装需要重新安装一次。

若要重新安装同一版本并重新解析依赖，请使用 `--force`。如果另一个受管理的包拥有冲突的命令，`--force` 还会移除该包。

```bash
vp install -g --force typescript@5.7.3
```

## 安装脚本 {#install-scripts}

npm 12 会阻止 `allow-scripts` 设置未涵盖的包运行安装脚本。虽然安装或更新成功，但需要 `postinstall` 脚本的命令可能失败。此时 Vite+ 会在警告中列出被阻止的脚本。使用 npm 12 更新旧版 npm 安装的包时，也会阻止其脚本运行。

要允许这些脚本，请将软件包添加到用户级 `.npmrc` 文件中：

```ini [~/.npmrc]
allow-scripts=@opencode/cli,esbuild
```

请将所有包放在同一列表中，因为 npm 只读取最后一行 `allow-scripts`。环境变量 `npm_config_allow_scripts` 会覆盖 `.npmrc` 中的列表。对于来自文件夹、tar 包、Git 仓库或 URL 的包，请添加来源（例如 `my-tool@/path/to/my-tool.tgz`），不要使用包名。文件夹请使用不含符号链接的真实路径，Git 源请省略 `#ref`。

然后再次运行 `vp install -g` 命令。如果之前执行的是更新，请在运行 `vp update -g` 时带上包名，例如 `vp update -g @opencode/cli`。如果没有更新版本，它会重新安装当前版本，保留已记录的标签或范围。对于来自文件夹、tar 包、Git 仓库或 URL 的包，请使用其来源替代包名。

npm 12 还会拒绝从 Git 仓库或远程 URL 安装。要允许安装命令行中指定的软件包，请在用户级 `.npmrc` 文件中设置 `allow-git=root` 或 `allow-remote=root`。

## 更新软件包 {#updating-packages}

更新会保留安装时记录的版本规格。使用 `some-pkg@nightly` 安装的软件包会更新到该标签的最新版本；版本范围则会继续限制更新范围。

```bash
vp update -g some-pkg
vp update -g some-pkg@latest
vp update -g --latest
```

With --latest, future updates follow the latest tag instead of the original tag or version range.

`vp update -g` 会跳过从本地文件夹、tar 包、Git 或 URL 安装的包，`vp outdated -g` 也不会列出它们。要更新此类包，请再次传入其来源：

```bash
vp update -g ./my-tool
```

未使用 `--latest` 且未指定版本时，更新会安装已记录的标签或范围解析出的发行版。如果该发行版已弃用，或其 `engines.node` 不包含更新时使用的 Node.js 版本，就会在高于已安装版本且不超过解析版本的范围内，安装没有这两个问题的最新发行版。如果没有符合条件的版本，则保留已安装版本并发出警告说明原因。使用 `--latest` 或显式指定版本时，会直接安装请求解析出的发行版。若该版本已弃用或其 `engines.node` 不包含相应 Node.js 版本，则会发出警告。
