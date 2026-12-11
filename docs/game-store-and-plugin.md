# 商城与插件包

## 当前能力

- 商城分为「游戏」和「工具」。游戏沿用激活码兑换，工具可发布为免费或兑换后下载。
- 游戏状态包括：未拥有、已拥有、未安装、已安装、可更新。
- 激活码兑换权益。
- 安装时实际读取 zip 插件包并解压到本地插件目录。
- 卸载时删除已安装目录。
- 版本更新通过比较已安装版本与最新发布版本判断。
- 工具箱和游戏中心均可拖入或选择一个 ZIP。系统会读取包内清单，按类型安装，并提供打开链接。已有 ZIP 可以离线导入。

## ZIP 清单与工具发布

ZIP 根目录必须包含 `manifest.json`，网页入口与依赖资源放在同一包内。游戏包可声明 `"pluginType": "game"` 并继续使用 `gameCode`。旧游戏包只含 `gameCode` 时仍能识别。工具使用 `"pluginType": "tool"` 与 `toolCode`。原游戏清单里的 `"type": "iframe"` 仍然表示运行方式。

```json
{
  "pluginType": "tool",
  "toolCode": "classroom-timer",
  "name": "课堂计时器",
  "description": "在课堂大屏上显示剩余时间。",
  "version": "1.0.0",
  "entry": "web/index.html"
}
```

- `toolCode` 由小写字母、数字、下划线或连字符组成，首字符为字母或数字，最长 64 个字符。
- `version` 使用三段数字。更新沿用原编号并递增版本。
- `entry` 是指向包内 HTML 文件的相对路径。工具在受限 iframe 中运行，通过相对 URL 加载打包的网页资源。
- 可选的 `capabilities` 列表声明工具与平台的交互。声明 `classroomRoster` 的工具需要教师在每次打开时授权，随后可读取班级、学生姓名、学号和用于区分学生的 ID。声明 `localStorage` 的工具可保存自己的设置，设置按当前教师、工具编号和本机浏览器分开。工具通过消息接口获取这些能力。
- 教师端安装位置为 `<插件安装根目录>/tools/<userId>/<toolCode>/`。同编号导入会替换本机版本，商城只在云端版本更高时显示更新按钮。
- 工具源码和打包脚本放在独立的 [eduplay-tools 仓库](https://github.com/Flittly/eduplay-tools)。在管理后台的「工具管理」上传 ZIP，选择版本和获取方式，再点上架。后台启动时会登记目录中已有的 `{toolCode}-{version}.zip`。工具商品和版本元信息分别记录在 `tool_product` 和 `tool_package`，管理员可选择已登记版本上架或导出 ZIP。工具文件保存在云端 `EDUPLAY_TOOL_PACKAGE_DIR`（默认 `./plugins/tools`）。
- 「兑换码」支持为游戏或工具批量生成、导出和作废未使用的码。教师兑换后获得该工具的商城下载权益，更新到新发布的版本无需再次兑换。
- 上架、下架和兑换权益控制云端商城目录及下载。此前已安装的工具和已有 ZIP 的离线导入仍可使用。

## 游戏插件包

包目录：

```text
backend/plugins/packages/{gameCode}-{version}.zip
```

安装目录：

```text
backend/plugins/installed/{userId}/{gameCode}/{version}
```

## 测试激活码

```text
PROVINCE-PUZZLE-2026
```

激活码只能使用一次。

## 已购权益

`user_entitlement` 记录教师与游戏的权益关系，来源为激活码。

只有拥有权益的教师才能安装对应游戏。

## 说明

当前激活码替代线上支付。后续接入真实支付后，`user_entitlement.source` 可以扩展为 `ORDER`、`FREE` 等。
