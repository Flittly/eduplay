/**
 * 把后端 fat jar 展开成「薄启动 jar + lib/*.jar + app/」的目录结构。
 *
 * 为什么这么做（2026-11-26 实测，真实库 114 学生 / 165 个游戏包，3 轮交错取中位）：
 *   单 jar（现状）            -XX:TieredStopAtLevel=1    8.30s
 *   展开目录                  -XX:TieredStopAtLevel=1    6.03s   ← 再省 2.27s（-27%）
 *
 * 原因是省 CPU 而不是省 I/O：BOOT-INF/lib 下 86 个依赖 jar 里有 85 个是 STORED
 * （不压缩），总字节数展开前后都是 74 MB。但单 jar 时每加载一个类都要穿过
 * 「外层 zip → 内层 jar → entry」两层寻址；展开后是普通的文件读。
 * 启动期要加载 1.8 万个类，这点寻址开销被放大到秒级。
 *
 * 产物目录 build/backend-dist 会被 electron-builder 的 extraResources 原样拷到
 * 安装目录的 resources/backend。它属于构建脚手架，已在 .gitignore 里排除。
 *
 * 用法：node scripts/extract-backend.js
 *       （dist / dist:portable / dist:portable:32 都会先跑它，不必手动调用）
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const DESKTOP_DIR = path.join(__dirname, "..");
const JAR = path.join(DESKTOP_DIR, "..", "backend", "target", "eduplay-backend.jar");
const OUT_DIR = path.join(DESKTOP_DIR, "build", "backend-dist");

/** 找一个可用的 java：优先 JAVA_HOME，其次 PATH。 */
function resolveJava() {
  const home = process.env.JAVA_HOME;
  if (home) {
    const candidate = path.join(home, "bin", process.platform === "win32" ? "java.exe" : "java");
    if (fs.existsSync(candidate)) return candidate;
  }
  return process.platform === "win32" ? "java.exe" : "java";
}

function main() {
  if (!fs.existsSync(JAR)) {
    console.error(`[jar] 找不到后端 jar：${JAR}`);
    console.error("[jar] 先构建后端：mvn -DskipTests package");
    process.exit(1);
  }

  const java = resolveJava();
  console.log(`[jar] jar   = ${JAR} (${(fs.statSync(JAR).size / 1048576).toFixed(1)} MB)`);
  console.log(`[jar] java  = ${java}`);

  // 每次都重建：残留旧版本的 lib 会让产物里混进两份依赖。
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  try {
    execFileSync(java, [
      "-Djarmode=tools",
      "-jar", JAR,
      "extract",
      "--destination", OUT_DIR,
    ], { stdio: "inherit", cwd: DESKTOP_DIR });
  } catch (err) {
    console.error(`[jar] 展开失败：${err.message}`);
    console.error("[jar] 需要 JDK 17+（-Djarmode=tools 是 Spring Boot 3.2+ 的官方能力）");
    process.exit(1);
  }

  // 自检：这三个缺一个，运行时就是「找不到主类」或「找不到依赖」。
  const launcher = path.join(OUT_DIR, "eduplay-backend.jar");
  const libDir = path.join(OUT_DIR, "lib");
  const problems = [];
  if (!fs.existsSync(launcher)) problems.push("缺少薄启动 jar eduplay-backend.jar");
  if (!fs.existsSync(libDir)) problems.push("缺少 lib/ 目录");
  const libCount = fs.existsSync(libDir) ? fs.readdirSync(libDir).filter((f) => f.endsWith(".jar")).length : 0;
  if (libCount === 0) problems.push("lib/ 里没有 jar");
  if (problems.length) {
    console.error(`[jar] 产物不完整：${problems.join("；")}`);
    process.exit(1);
  }

  const bytes = (function walk(dir) {
    let sum = 0;
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, item.name);
      sum += item.isDirectory() ? walk(full) : fs.statSync(full).size;
    }
    return sum;
  })(OUT_DIR);

  console.log(`[jar] OK  ${libCount} 个依赖 jar，共 ${(bytes / 1048576).toFixed(1)} MB -> ${OUT_DIR}`);
}

main();
