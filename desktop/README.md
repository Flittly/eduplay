# EduPlay Desktop

EduPlay 老师端桌面窗口壳（Electron）。

它负责：

- 启动内嵌的 Spring Boot 本地后端（H2 + 游戏插件）
- 自动寻找空闲端口
- 打开原生窗口加载老师前端
- 把数据保存在用户目录：`%APPDATA%/EduPlay/data`

## 开发运行

先确保后端 jar 存在：

```powershell
cd E:\Self\workspace\eduplay\backend
npm --prefix E:\Self\workspace\eduplay\frontend run build
mvn -DskipTests package
```

再启动桌面壳：

```powershell
cd E:\Self\workspace\eduplay-desktop
npm install
$env:EDUPLAY_CLOUD_URL="http://localhost:18080"
npm start
```

## 打包安装包

打包前会先跑 `scripts/extract-backend.js`，把后端 fat jar 展开成
`build/backend-dist/`（薄启动 jar + `lib/*.jar`），再由 electron-builder 整目录
复制为 `resources/backend/`。

**为什么不直接拷 jar**：单 jar 里 85 个依赖包被套在外层 zip 里，启动时每加载一个
类都要穿过两层寻址；展开成普通文件后实测后端就绪从 8.3 秒降到 6.0 秒（-2.3 秒）。
`dist` / `dist:portable` / `dist:portable:32` 都已自动包含这一步，不用手动跑；
单独生成产物用 `npm run jar:extract`。

还需要把 JRE 放进 `resources/jre`，才能让没有装 Java 的电脑运行。

```powershell
npm run dist
```

安装包输出在 `release/`。
