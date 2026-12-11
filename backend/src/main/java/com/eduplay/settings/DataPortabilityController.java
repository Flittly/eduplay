package com.eduplay.settings;

import com.eduplay.auth.AuthContext;
import com.eduplay.common.BusinessException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.lang.management.ManagementFactory;
import java.lang.management.RuntimeMXBean;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;

/**
 * 数据可携带性：把「备份」和「报障」这两件单机软件最要紧的事做成两个按钮。
 *
 * <h2>为什么导出的备份要绕开「复制文件」</h2>
 * 后端运行时数据库文件是开着的，直接复制 {@code .mv.db} 可能拿到写入中途的
 * 半截状态 —— 恢复出来就是一个坏库。H2 提供的 {@code BACKUP TO} 会在引擎内部
 * 取一致快照再压缩，这才是运行期唯一正确的导出方式。
 *
 * <p>代价是这条语句是 H2 专有语法。本平台本地库固定为 H2（见 application-local.yml），
 * 这个前提成立；将来若换 MySQL 需要另行实现，注释留在这里避免后人误以为通用。
 *
 * <h2>为什么诊断包由后端生成而不由桌面壳生成</h2>
 * 后端可以检查自身的运行状态、数据库连接及各表行数。
 * 桌面版和浏览器版（{@code java -jar} 直接运行）共用同一套诊断流程。
 */
@RestController
@RequestMapping("/api/v1/settings")
public class DataPortabilityController {

    private static final Logger log = LoggerFactory.getLogger(DataPortabilityController.class);

    private static final DateTimeFormatter FILE_STAMP = DateTimeFormatter.ofPattern("yyyyMMdd-HHmm");

    /** 诊断包里只带日志的尾巴：完整 backend.log 可能几十 MB，微信发不出去。 */
    private static final int LOG_TAIL_LINES = 200;
    private static final int LOG_TAIL_BYTES = 256 * 1024;

    private final JdbcTemplate jdbcTemplate;
    private final String platformVersion;
    private final String dataSourceUrl;
    private final String dataDir;
    private final String serverPort;

    public DataPortabilityController(
            JdbcTemplate jdbcTemplate,
            @Value("${eduplay.version:unknown}") String platformVersion,
            @Value("${spring.datasource.url:}") String dataSourceUrl,
            @Value("${EDUPLAY_DATA_DIR:}") String dataDir,
            @Value("${server.port:}") String serverPort
    ) {
        this.jdbcTemplate = jdbcTemplate;
        this.platformVersion = platformVersion;
        this.dataSourceUrl = dataSourceUrl;
        this.dataDir = dataDir;
        this.serverPort = serverPort;
    }

    @GetMapping("/export-data")
    public ResponseEntity<StreamingResponseBody> exportData() throws IOException {
        AuthContext.requireAdmin();
        requireFileH2();

        Path tempDir = Files.createTempDirectory("eduplay-export-");
        Path snapshot = tempDir.resolve("snapshot.zip");
        try {
            // H2 只接受单引号字符串字面量； Windows 反斜杠在 H2 里会被当成转义符，
            // 统一换成 / 最稳妥（Java 和 H2 都认）。
            String target = snapshot.toAbsolutePath().toString().replace('\\', '/');
            jdbcTemplate.execute("BACKUP TO '" + target.replace("'", "''") + "'");
        } catch (RuntimeException ex) {
            deleteQuietly(tempDir);
            throw ex;
        }

        String filename = "eduplay-data-" + LocalDateTime.now().format(FILE_STAMP) + ".zip";
        String manual = restoreManual();
        StreamingResponseBody body = outputStream -> {
            try {
                repackToStream(snapshot, manual, outputStream);
                log.info("流式导出数据快照成功：{}", filename);
            } finally {
                deleteQuietly(tempDir);
            }
        };
        return ResponseEntity.ok()
                .cacheControl(org.springframework.http.CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .body(body);
    }

    @GetMapping("/diagnose")
    public ResponseEntity<byte[]> diagnose() throws IOException {
        AuthContext.requireAdmin();

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(out)) {
            putEntry(zip, "诊断报告.txt", buildDiagnosisReport());
            String tail = readLogTail();
            if (tail != null) {
                putEntry(zip, "backend.log（最近" + LOG_TAIL_LINES + "行）.txt", tail);
            }
        }
        byte[] body = out.toByteArray();
        log.info("生成诊断包成功：{} 字节", body.length);
        return fileResponse(body, "eduplay-diagnose-" + LocalDateTime.now().format(FILE_STAMP) + ".zip");
    }

    // ── 导出 ──────────────────────────────────────────────────────────

    /**
     * H2 的备份产物本身就是只含 {@code eduplay.mv.db} 的 zip。
     * 原样返回也能用，但老师打开来看只有一个孤零零的数据库文件，不知道该拿它干什么。
     * 所以重新打一次包，多塞一份中文说明。
     */
    private void repackToStream(Path h2Snapshot, String manual, java.io.OutputStream out) throws IOException {
        try (ZipOutputStream zip = new ZipOutputStream(out);
             ZipFile source = new ZipFile(h2Snapshot.toFile())) {

            ZipEntry dbEntry = source.getEntry("eduplay.mv.db");
            if (dbEntry == null) {
                throw new IOException("H2 备份包内没有 eduplay.mv.db");
            }
            zip.putNextEntry(new ZipEntry("eduplay.mv.db"));
            try (InputStream in = source.getInputStream(dbEntry)) {
                in.transferTo(zip);
            }
            zip.closeEntry();

            putEntry(zip, "如何恢复数据.txt", manual);
        }
    }

    private String restoreManual() {
        return """
                这是 EduPlay 的数据备份包。

                里面有什么
                  eduplay.mv.db —— 班级、学生名单、积分、游戏安装记录，全部数据都在这一个文件里。

                怎么恢复
                  1. 完全退出 EduPlay（右下角托盘图标也要退出）。
                  2. 打开程序旁边的「EduPlay-用户数据（请勿删除）」文件夹。
                  3. 进入里面的 data 子目录，会看到一个 eduplay.mv.db。
                  4. 把它改名成 eduplay.mv.db.old（先留着，别删）。
                  5. 把本压缩包里的 eduplay.mv.db 放到同一个位置。
                  6. 重新打开 EduPlay。

                注意
                  恢复会把数据退回到导出那一刻，之后新增的内容会丢失。
                  如果 data 目录里还有 eduplay.lock.db 或 eduplay.trace.db，一并删掉再启动。

                版本：%s
                """.formatted(platformVersion);
    }

    // ── 诊断 ──────────────────────────────────────────────────────────

    private String buildDiagnosisReport() {
        StringBuilder sb = new StringBuilder();
        sb.append("EduPlay 诊断报告\n");
        sb.append("生成时间：").append(LocalDateTime.now()).append('\n');
        sb.append("平台版本：").append(platformVersion).append('\n');
        sb.append("服务端口：").append(serverPort.isBlank() ? "未知" : serverPort).append('\n');
        sb.append('\n');

        sb.append("── 运行环境 ──\n");
        sb.append("Java：").append(System.getProperty("java.version"))
                .append(" (").append(System.getProperty("java.vendor")).append(")\n");
        sb.append("JVM：").append(System.getProperty("java.vm.name"))
                .append(' ').append(System.getProperty("java.vm.version")).append('\n');
        sb.append("操作系统：").append(System.getProperty("os.name"))
                .append(' ').append(System.getProperty("os.version"))
                .append(' ').append(System.getProperty("os.arch")).append('\n');
        sb.append("文件编码：").append(System.getProperty("file.encoding")).append('\n');
        sb.append("默认时区：").append(TimeZone.getDefault().getID()).append('\n');
        RuntimeMXBean runtime = ManagementFactory.getRuntimeMXBean();
        sb.append("已运行：").append(runtime.getUptime() / 1000).append(" 秒\n");
        sb.append('\n');

        Runtime mem = Runtime.getRuntime();
        sb.append("── 内存 ──\n");
        sb.append("最大堆：").append(mb(mem.maxMemory())).append('\n');
        sb.append("已占用：").append(mb(mem.totalMemory() - mem.freeMemory())).append('\n');
        sb.append("已申请：").append(mb(mem.totalMemory())).append('\n');
        sb.append('\n');

        sb.append("── 数据库 ──\n");
        sb.append("类型：").append(dataSourceUrl.startsWith("jdbc:h2:") ? "H2" : "其他").append('\n');
        Path dbFile = resolveDatabaseFile();
        if (dbFile != null && Files.exists(dbFile)) {
            try {
                sb.append("文件：").append(dbFile.toAbsolutePath()).append('\n');
                sb.append("大小：").append(mb(Files.size(dbFile))).append('\n');
            } catch (IOException ex) {
                sb.append("文件：读取失败 ").append(ex.getMessage()).append('\n');
            }
            Path parent = dbFile.getParent();
            if (parent != null) {
                appendSiblings(sb, parent);
            }
        } else {
            sb.append("文件：未定位到（数据目录未通过 EDUPLAY_DATA_DIR 传入）\n");
        }

        sb.append("探针：");
        try {
            Integer probe = jdbcTemplate.queryForObject("select 1", Integer.class);
            sb.append(probe != null && probe == 1 ? "正常" : "异常").append('\n');
        } catch (Exception ex) {
            sb.append("失败 —— ").append(ex.getMessage()).append('\n');
        }
        sb.append('\n');

        sb.append("── 数据量 ──\n");
        appendTableCounts(sb);
        sb.append('\n');

        sb.append("── 自动备份 ──\n");
        List<String> backups = listBackups();
        if (backups.isEmpty()) {
            sb.append("（暂无）\n");
        } else {
            for (String name : backups) {
                sb.append(name).append('\n');
            }
        }

        return sb.toString();
    }

    private void appendSiblings(StringBuilder sb, Path dir) {
        try (var stream = Files.list(dir)) {
            List<Path> files = stream
                    .filter(Files::isRegularFile)
                    .sorted(Comparator.comparing(Path::getFileName))
                    .toList();
            for (Path file : files) {
                String name = file.getFileName().toString();
                if (name.startsWith("eduplay.")) {
                    try {
                        sb.append("  同目录：").append(name)
                                .append("  ").append(mb(Files.size(file))).append('\n');
                    } catch (IOException ignored) {
                        // 单个文件读不到不影响整体
                    }
                }
            }
        } catch (IOException ignored) {
            // 目录列不出来就算了
        }
    }

    private void appendTableCounts(StringBuilder sb) {
        List<String> tables;
        try {
            // 本库连接串带 DATABASE_TO_LOWER=TRUE（见 application-local.yml），
            // 元数据里的标识符是小写的 —— 拿 'PUBLIC' 去等值比较会一条都查不到，
            // 表现为「数据量」整段空白却没有任何报错。所以两边都转小写比较。
            tables = jdbcTemplate.queryForList(
                    "select table_name from information_schema.tables "
                            + "where lower(table_schema) = 'public' "
                            + "and lower(table_type) = 'base table' "
                            + "order by table_name",
                    String.class);
        } catch (Exception ex) {
            sb.append("读取表清单失败：").append(ex.getMessage()).append('\n');
            return;
        }
        if (tables.isEmpty()) {
            sb.append("（未读到任何业务表）\n");
            return;
        }
        for (String table : tables) {
            // 表名来自 information_schema，不是外部输入；仍做一次标识符白名单校验，
            // 避免以后有人把这段逻辑挪到别处以参数形式传入。
            if (!table.matches("[A-Za-z0-9_]+")) {
                continue;
            }
            try {
                Long count = jdbcTemplate.queryForObject(
                        "select count(*) from " + table, Long.class);
                sb.append(String.format(Locale.ROOT, "  %-28s %d%n", table, count == null ? 0 : count));
            } catch (Exception ex) {
                sb.append(String.format(Locale.ROOT, "  %-28s 读取失败%n", table));
            }
        }
    }

    // ── 公共 ──────────────────────────────────────────────────────────

    private void requireFileH2() {
        if (!dataSourceUrl.startsWith("jdbc:h2:file:")) {
            throw new BusinessException(
                    "EXPORT_UNSUPPORTED",
                    "当前仅支持导出本地 H2 文件库"
            );
        }
    }

    private ResponseEntity<byte[]> fileResponse(byte[] body, String filename) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_OCTET_STREAM);
        // 文件名刻意用 ASCII：中文名要走 RFC 5987 的 filename*，而前端本来就会
        // 用 blob 下载时自己起名，这里保持最简单可靠的写法。
        headers.setContentDisposition(
                ContentDisposition.attachment().filename(filename, StandardCharsets.UTF_8).build()
        );
        headers.setContentLength(body.length);
        // 导出内容是数据快照，绝不能被任何中间层缓存
        headers.setCacheControl("no-store");
        return ResponseEntity.ok().headers(headers).body(body);
    }

    private void putEntry(ZipOutputStream zip, String name, String content) throws IOException {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(content.getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();
    }

    private Path resolveDatabaseFile() {
        if (dataSourceUrl.startsWith("jdbc:h2:file:")) {
            String raw = dataSourceUrl.substring("jdbc:h2:file:".length());
            int semicolon = raw.indexOf(';');
            if (semicolon >= 0) {
                raw = raw.substring(0, semicolon);
            }
            try {
                Path path = Paths.get(raw);
                // 连接串是相对路径时，基准是进程工作目录（桌面壳把 cwd 设成数据目录）
                if (!path.isAbsolute()) {
                    path = Paths.get(System.getProperty("user.dir")).resolve(path);
                }
                // ⚠ H2 的连接串里**不带文件后缀**：jdbc:h2:file:./data/eduplay 实际
                // 对应 ./data/eduplay.mv.db。少补这一段会让诊断报告永远显示
                // 「未定位到数据库文件」—— 第一版就在这里踩了，接口跑通但内容是错的。
                String name = path.getFileName().toString();
                if (!name.toLowerCase(Locale.ROOT).endsWith(".mv.db")) {
                    Path withSuffix = path.resolveSibling(name + ".mv.db");
                    if (Files.exists(withSuffix) || !Files.exists(path)) {
                        path = withSuffix;
                    }
                }
                return path;
            } catch (Exception ignored) {
                return null;
            }
        }
        return null;
    }

    private List<String> listBackups() {
        Path dir = resolveBackupDir();
        if (dir == null || !Files.isDirectory(dir)) {
            return List.of();
        }
        try (var stream = Files.list(dir)) {
            List<String> names = new ArrayList<>(stream
                    .map(p -> p.getFileName().toString())
                    .filter(name -> name.matches("eduplay-\\d{4}-\\d{2}-\\d{2}\\.mv\\.db"))
                    .toList());
            names.sort(Comparator.reverseOrder());
            return names;
        } catch (IOException ex) {
            return List.of();
        }
    }

    private Path resolveBackupDir() {
        String root = dataDir;
        if (root == null || root.isBlank()) {
            // 浏览器版（java -jar 直接跑）没有壳子传环境变量，按工作目录兜底：
            // 桌面壳把 cwd 设成 userData，所以 <cwd>/backups 与壳子的布局一致。
            root = System.getProperty("user.dir");
        }
        return Paths.get(root, "backups");
    }

    private String readLogTail() {
        String root = dataDir;
        if (root == null || root.isBlank()) {
            root = System.getProperty("user.dir");
        }
        Path logFile = Paths.get(root, "backend.log");
        if (!Files.isRegularFile(logFile)) {
            return null;
        }
        try {
            long size = Files.size(logFile);
            long from = Math.max(0, size - LOG_TAIL_BYTES);
            byte[] buffer = new byte[(int) (size - from)];
            try (RandomAccessFile raf = new RandomAccessFile(logFile.toFile(), "r")) {
                raf.seek(from);
                raf.readFully(buffer);
            }
            String text = new String(buffer, StandardCharsets.UTF_8);
            String[] lines = text.split("\\R");
            int start = Math.max(0, lines.length - LOG_TAIL_LINES);
            StringBuilder sb = new StringBuilder();
            if (from > 0) {
                sb.append("（仅显示文件末尾部分，完整内容请查看 backend.log）\n\n");
            }
            for (int i = start; i < lines.length; i += 1) {
                sb.append(lines[i]).append('\n');
            }
            return sb.toString();
        } catch (IOException ex) {
            return "日志读取失败：" + ex.getMessage() + "\n";
        }
    }

    private static String mb(long bytes) {
        return String.format(Locale.ROOT, "%.1f MB", bytes / 1024.0 / 1024.0);
    }

    private static void deleteQuietly(Path dir) {
        try (var stream = Files.walk(dir)) {
            stream.sorted(Comparator.reverseOrder()).forEach(path -> {
                try {
                    Files.deleteIfExists(path);
                } catch (IOException ignored) {
                    // 临时文件删不掉就交给系统清理
                }
            });
        } catch (IOException ignored) {
            // 同上
        }
    }
}
