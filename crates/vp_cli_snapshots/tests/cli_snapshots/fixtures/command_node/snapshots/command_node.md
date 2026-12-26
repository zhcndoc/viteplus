# command_node

## `vp node -v`

简写：从 package.json 的 engines.node 中解析出的版本

```
<version>
```

## `vp node script.js`

执行本地 JS 文件（主要用例）

```
node version: <version>
script args: []
```

## `vp node script.js foo bar --flag`

将脚本参数传递给本地文件

```
node version: <version>
script args: ["foo","bar","--flag"]
```

## `vp node script.js --help`

Forward help to the script

```
node version: <version>
script args: ["--help"]
```

## `vp env exec --node 20.20.2 node script.js -h`

Forward short help after selecting Node.js

```
node version: <version>
script args: ["-h"]
```

## `vp help node`

Explicit help still describes the Vite+ command

```
VITE+ - The Unified Toolchain for the Web

Usage: vp env exec [OPTIONS] [COMMAND]...

Execute a command in a resolved or explicit environment

Arguments:
  [COMMAND]...  Command and arguments to run

Options:
  --node <NODE>                        Node.js version to use (e.g., "20.18.0", "lts", "^20.0.0"). If omitted and command is node/npm/npx or a global package binary, version is resolved automatically (same as shim behavior)
  --npm <NPM>                          npm version to use (alias for --package-manager npm@<version>)
  --package-manager <PACKAGE_MANAGER>  Package manager and version to use (for example, pnpm@10)
  -h, --help                           Print help

Examples:
  vp env exec --node lts node -v                     # Override Node.js
  vp env exec --package-manager pnpm@12 pnpm install # Override the package manager
  vp env exec node -v                                # Resolve the full environment

Documentation: https://viteplus.dev/guide/env
```

## `vp node -e 'console.log('\''Hello from vp node'\'')'`

通过 -e 执行内联脚本

```
Hello from vp node
```

## `vp env exec node -v`

等价性检查：输出与简写形式相同

```
<version>
```
