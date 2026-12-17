# RepoTask

RepoTask 是一个用于独立项目和 pnpm 工作区的任务执行工具。

## 功能

- **按顺序执行任务**：依次运行类型检查、代码检查和测试，遇到失败就停止。
- **并行执行工作区脚本**：用一条命令运行多个子包的同名脚本，自动跳过未定义该脚本的包。
- **查看嵌套任务树**：在交互式终端里查看各子包的任务进度、输出和失败位置。
- **注册自定义任务**：在 `repotask.config.ts` 中为常用命令命名，与内置任务组合使用。

## 使用

RepoTask 需要 Node.js 24 或更高版本，以及 pnpm 10 或更高版本。目前未发布到 npm，请在项目中通过本地路径引用。

### 按顺序执行

用逗号分隔任务名。`exec` 按列出的顺序执行，遇到失败就停止。例如，只有类型检查通过后才会运行 Oxlint：

```sh
pnpm exec task exec typecheck,oxlint:check
```

### 执行外部命令

把可执行文件和参数写在 `--` 后面。RepoTask 会分别传递各个参数，不会将它们拼成 Shell 表达式。可以用 `--name` 指定任务的显示名称。

```sh
pnpm exec task exec --name=build -- node scripts/build.js
```

### 在工作区中并行执行

例如，在各子包的 `package.json` 中定义 `check` 脚本。脚本里可以直接使用 `task`：

```json
{
  "scripts": {
    "check": "task exec typecheck,oxlint:check"
  }
}
```

在工作区根目录运行：

```sh
pnpm exec task workspace check
```

各子包并行运行 `check`，每个包内仍按顺序执行 `typecheck` 和 `oxlint:check`。当前包自身不参与执行。任一子包失败，整个任务就会失败。

要在同一棵任务树中查看嵌套任务，请在根项目和子包中使用相同版本的 RepoTask。

## 内置任务

请在使用 RepoTask 的项目中安装对应工具。

| 任务                             | 用途                                                        |
| -------------------------------- | ----------------------------------------------------------- |
| `typecheck`                      | 检查 TypeScript 类型                                        |
| `vitest`                         | 使用 Vitest 运行一次非交互式测试                            |
| `oxlint:check`、`oxlint:fix`     | 使用 Oxlint 检查或修复代码                                  |
| `oxfmt:check`、`oxfmt:fix`       | 使用 Oxfmt 检查格式或将格式化结果写回文件（不含工作区子包） |
| `prettier:check`、`prettier:fix` | 使用 Prettier 检查或调整代码格式                            |
| `stylua:check`、`stylua:fix`     | 使用 StyLua 检查或调整 Lua 代码格式                         |

## 注册自定义任务

在项目目录下创建 `repotask.config.ts`。以下示例适用于在 `package.json` 中声明了 `"type": "module"` 的 ESM 项目：

```ts
import { defineConfig } from "@qihaodev/repotask";

export default defineConfig({
  tasks: {
    // 命令和参数固定时，直接写成对象
    "test:unit": { executable: "vitest", args: ["run"] },

    // 参数取决于当前项目时，用同步函数返回命令对象
    project(context) {
      return {
        executable: "node",
        args: ["-e", "console.log(process.argv[1])", context.project.name],
      };
    },
  },
});
```

自定义任务可以单独运行，也可以和内置任务组合：

```sh
# 打印当前项目名称
pnpm exec task exec project

# 类型检查通过后运行单元测试（需安装 Vitest）
pnpm exec task exec typecheck,test:unit
```

### 配置规则

- 自定义任务不能与内置任务重名。
- `executable` 指定可执行文件，`args` 是参数数组，默认为 `[]`。使用 `env` 覆盖环境变量。
- `cwd` 默认为当前包目录。即使使用工作区共享配置，相对路径也以当前包目录为基准，而不是配置文件所在目录。
- 在 pnpm 工作区中，RepoTask 从当前包目录向上查找，直到工作区根目录。只加载最近的一份配置，不合并多份配置。
- 只有按名称执行任务时才会加载配置。`exec -- <命令>` 不加载配置，`workspace` 直接调用各子包的脚本。

Node.js 会直接执行配置文件，不做类型检查。请只使用可信的配置，并避免使用需要编译转换的 TypeScript 语法。

## 许可证

[MIT](LICENSE)
