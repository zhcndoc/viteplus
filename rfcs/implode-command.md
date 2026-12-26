# RFC：Implode（自卸载）命令

## 状态

已实现。

## 背景

一次安装可能涉及多个目录和 shell 配置文件。`vp implode` 通过 [`VpDirs`](./directory-layout.md#category-mapping) 查找安装位置，并在删除前检查哪些文件属于 Vite+。shell 配置文件可以加载 `<CONFIG>` 中的脚本，Windows 的用户 `PATH` 可以同时包含 `<BIN>` 和 `<DATA>/fallback-bin`。

## 目标

1. 提供一个单一命令，彻底从系统中移除 Vite+
2. 清理 shell 配置文件（移除 source 行及相关注释）
3. 删除已确认属于 Vite+ 的文件，同时保留共享目录中的无关文件
4. 处理 Windows 特定的清理（用户 PATH、被锁定的二进制文件）
5. 要求显式确认，以防止意外卸载。

## 非目标

1. 选择性移除（例如，保留已下载的 Node.js 版本）
2. 移除前备份
3. 删除项目级别的 `vite-plus` npm 依赖。

## 用户故事

以下示例展示了使用 `VP_HOME=/home/user/.vite-plus` 的单根目录安装。分离式安装可能列出多个目录和独立的 shim 位置。

### 故事 1：交互式卸载

```bash
$ vp implode
warn: 这将从你的系统中完全移除 vite-plus！

  目录：/home/user/.vite-plus
  需要清理的 Shell 配置文件：
    - ~/.zshenv
    - ~/.bashrc

输入 uninstall 以确认：
uninstall
✓ 已清理 ~/.zshenv
✓ 已清理 ~/.bashrc
✓ 已移除 /home/user/.vite-plus

✓ vite-plus 已从你的系统中移除。
note: 重启终端以应用 shell 更改。
```

### 故事 2：非交互式卸载（CI）

```bash
$ vp implode --yes
✓ 已清理 ~/.zshenv
✓ 已清理 ~/.bashrc
✓ 已移除 /home/user/.vite-plus

✓ vite-plus 已从你的系统中移除。
note: 重启终端以应用 shell 更改。
```

### 故事 3：未安装

```bash
$ vp implode --yes
info: vite-plus 未安装（目录不存在）
```

### 故事 4：没有 TTY 且未使用 --yes

```bash
$ echo "" | vp implode
无法请求确认：stdin 不是 TTY。请使用 --yes 跳过确认。
```

## 技术设计

### 命令接口

```
vp implode [OPTIONS]

Options:
  -y, --yes   跳过确认提示
  -h, --help  显示帮助
```

### 命令名称：`implode`

**决策**：遵循 mise 的惯例，使用 `implode` 作为自毁命令。

**考虑过的替代方案**：

- `self uninstall` / `self remove` —— 被 rustup 使用（`rustup self uninstall`）；需要子命令组
- `uninstall` —— 与包卸载操作含义不明确

**理由**：

- 单词短、易记、无歧义
- 遵循 mise 的先例（`mise implode`）
- 不会与包管理操作混淆

### 实现流程

#### 第 1 步：解析并校验移除目标

[该命令](../crates/vp_global_cli/src/commands/implode.rs)会检查 `<DATA>`、`<CACHE>`、`<CONFIG>` 和 `<STATE>`。某些根目录可能重合或彼此嵌套。如果所有目录都不存在，命令会成功退出。

在更改配置文件、`PATH` 或其他文件之前，该命令会排除文件系统根目录、用户主目录及其祖先目录。即使指定了 `--yes`，也会检查归属并制定移除计划。如果无法识别出任何托管目录或 shim，则拒绝继续执行。

#### 第 2 步：扫描 Shell 配置文件

Vite+ 会在每个受支持的 shell 配置文件中查找加载 `<CONFIG>` 下已解析脚本的行。它会保留受影响的内容以便清理。

#### 第 3 步：确认

除非传入 `--yes`：

- 如果 stdin 不是 TTY，则返回错误并提示使用 `--yes`
- 列出目录、shim 和受影响的 shell 配置文件，包括要保留的所有根目录
- 要求用户输入 `uninstall` 进行确认（类似 `rustup self uninstall`）

#### 第 4 步：清理 Shell 配置文件

对每个受影响的文件，移除：

1. 加载 `<CONFIG>` 中对应 shell 脚本的那一行
2. 其上一行的注释（`# Vite+ bin (https://viteplus.dev)`）
3. 注释前面的空行（由安装脚本添加）

shell 配置文件清理不是致命错误——如果某个文件无法写入，会打印警告并继续执行。

#### 第 5 步：清理 Windows PATH

在 Windows 上，除非设置了 `VP_SELF_SETUP_NO_MODIFY_PATH=1`，否则会从用户 `PATH` 中删除解析出的 `<BIN>` 和 `<DATA>/fallback-bin` 条目。

#### 第 6 步：删除已验证的文件

从两个 shim 位置删除已确认的 shim，并删除计划中指定的目录和 `current` 链接。单独解析出的 `<BIN>` 中可能有其他可执行文件，因此命令会保留该目录。Windows 可以推迟删除被锁定的文件，直到正在运行的 CLI 退出。

有关共享路径和应用专属路径的区别，请参阅[二进制文件归属](./directory-layout.md#bin-ownership-invariant)。

### 文件结构

```
crates/vp_global_cli/
├── src/
│   ├── commands/
│   │   ├── implode.rs        # 完整实现
│   │   ├── mod.rs            # 添加 implode 模块
│   │   └── ...
│   └── cli.rs                # 添加 Implode 命令变体
```

### 错误处理

| 错误                        | 行为                         |
| --------------------------------- | ------------------------------------ |
| 没有任何安装目录 | 报告未找到安装并以状态码 0 退出 |
| 移除目标受保护 | 在做出任何更改之前拒绝移除 |
| 无法确定用户 Home            | 返回错误                    |
| Shell 配置文件写入失败       | 警告并继续                  |
| Windows PATH 清理失败        | 警告并继续                  |
| 目录删除失败                | 返回错误                    |
| 未使用 --yes 且非 TTY        | 返回错误并给出建议          |

## 测试策略

### 单元测试

- `test_remove_vite_plus_lines_posix` — 从模拟的 `.zshrc` 中移除注释 + source 语句
- `test_remove_vite_plus_lines_fish` — 移除 fish 的 `source` 语法
- `test_remove_vite_plus_lines_no_match` — 当不存在 Vite+ 行时不做修改
- `test_remove_vite_plus_lines_absolute_path` — 处理 `/home/user/.vite-plus/env` 变体
- `test_remove_vite_plus_lines_preserves_surrounding` — 保留其他内容不变
- `test_clean_shell_profile_integration` — 基于 tempdir 的集成测试
- `test_execute_not_installed` — 将 `VP_HOME` 指向不存在的路径，验证成功

### CI 测试

在 `.github/workflows/ci.yml` 中，卸载测试会与升级测试一起运行，覆盖所有平台（所有平台使用 bash，Windows 上使用 powershell 和 cmd）：

1. 运行 `vp implode --yes`
2. 验证隔离测试安装中的托管路径已移除
3. 通过 `pnpm bootstrap-cli:ci` 重新安装
4. 验证重新安装可正常工作（`vp --version`）

### 手动测试

按照[隔离安装 CLI 的步骤](../CONTRIBUTING.md#isolated-cli-installation)操作。在同一个子 shell 中，先取消一次交互式卸载，再运行 `vp implode --yes`。确认托管文件已移除，共享 bin 目录中的无关文件仍然存在。使用隔离的 shell 配置文件进行配置清理测试。

## 参考文献

- [RFC：升级命令](./upgrade-command.md)
- [RFC：全局 CLI（Rust 二进制）](./global-cli-rust-binary.md)
- [安装脚本](../packages/cli/install.sh)
- [安装脚本（Windows）](../packages/cli/install.ps1)
