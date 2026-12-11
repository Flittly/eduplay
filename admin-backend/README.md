# EduPlay Admin Backend

EduPlay 管理端后端（云端），部署在服务器上，只连接 MySQL。

职责：

- 管理员登录 / 教师账号管理
- 游戏商品创建、插件包上传、上架/下架
- 激活码批量生成与导出
- 教师云端账号注册 / 登录
- 云端商城管理游戏和工具的发布、兑换码和下载安装权限。

不保存学生名单与学生积分。

> **关于名字**：模块名 `admin-backend` 是从"管理端"这个部署域取的，但它并非只服务管理后台——
> 老师端 App 调用的云端商城、激活码兑换与插件包下载接口（`/store/*`）也在这里。
> 之所以不叫 `cloud-backend`，是为了与 `frontend` / `backend` 这对命名保持同一维度。

## 数据库

默认数据库：`eduplay_cloud`

建表脚本：`src/main/resources/db/cloud/`

启动：

```powershell
$env:MYSQL_URL="jdbc:mysql://localhost:3306/eduplay_cloud?useUnicode=true&characterEncoding=utf8&serverTimezone=Asia/Shanghai&useSSL=false&allowPublicKeyRetrieval=true"
$env:MYSQL_USER="root"
$env:MYSQL_PASSWORD="你的密码"
mvn spring-boot:run
```

默认端口：`17070`，可通过 `SERVER_PORT` 环境变量覆盖。

管理后台的「工具管理」支持上传、导出 ZIP，选择上架版本以及免费或兑换后下载。ZIP 保存在 `EDUPLAY_TOOL_PACKAGE_DIR`，默认为 `./plugins/tools`。工具商品与发布设置记录在 `tool_product`，各版本的元信息、文件名、文件大小和 SHA-256 记录在 `tool_package`。V7 迁移会保留已有上架设置和兑换权益，后台启动时扫描目录补齐已有的 ZIP 版本记录。新增 ZIP 可通过管理后台上传即时登记，手动放入目录的包在下次重启后台时登记。包格式见[商城与插件包](../docs/game-store-and-plugin.md)。

首次启动会自动创建管理员：

```text
用户名：admin
密码：admin123
```

管理后台前端 `eduplay-admin-frontend` 的 Vite 代理已经指向 `http://localhost:17070`，直接运行即可对接。
