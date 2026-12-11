package com.eduplay.game;

import com.eduplay.common.BusinessException;
import com.eduplay.common.NotFoundException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.math.BigInteger;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.zip.CRC32;
import java.util.zip.ZipFile;

@Component
public class ToolPackageCatalog {
    private static final int MAX_MANIFEST_BYTES = 64 * 1024;
    private static final long MAX_UNCOMPRESSED_BYTES = 512L * 1024 * 1024;
    private static final int MAX_ENTRIES = 20_000;
    private static final String CODE_PATTERN = "[a-z0-9][a-z0-9_-]{0,63}";
    private static final String VERSION_PATTERN = "[0-9]+(?:\\.[0-9]+){2}";

    private final Path directory;
    private final JsonMapper mapper;

    public ToolPackageCatalog(@Value("${eduplay.plugins.tool-package-dir}") String directory, JsonMapper mapper) {
        this.directory = Path.of(directory).toAbsolutePath().normalize();
        this.mapper = mapper;
    }

    List<Tool> list() {
        if (Files.notExists(directory)) return List.of();
        try (var paths = Files.list(directory)) {
            return paths.filter(file -> file.getFileName().toString().endsWith(".zip"))
                    .filter(file -> Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS))
                    .map(this::readPublishedFile)
                    .filter(Objects::nonNull)
                    .sorted(Comparator.comparing(Tool::toolCode)
                            .thenComparing(Tool::version, (first, second) -> compareVersions(second, first)))
                    .toList();
        } catch (IOException ex) {
            throw new BusinessException("TOOL_CATALOG_FAILED", "无法读取工具包目录");
        }
    }

    Tool find(String code, String version) {
        if (!validCode(code) || !validVersion(version)) return null;
        Path file = directory.resolve(fileName(code, version));
        return Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) ? readPublishedFile(file) : null;
    }

    Tool require(String code, String version) {
        Tool tool = find(code, version);
        if (tool == null) throw new NotFoundException("工具包不存在");
        return tool;
    }

    Path path(Tool tool) {
        return directory.resolve(fileName(tool.toolCode(), tool.version()));
    }

    synchronized Tool save(MultipartFile file) {
        if (file.isEmpty()) throw invalid("请选择工具 ZIP");
        Path staged = null;
        try {
            Files.createDirectories(directory);
            staged = Files.createTempFile(directory, ".tool-", ".uploading");
            file.transferTo(staged);
            Tool tool;
            try (var zip = new ZipFile(staged.toFile())) {
                tool = readManifest(zip);
                validateContents(zip);
            }
            Path target = path(tool);
            if (Files.exists(target, LinkOption.NOFOLLOW_LINKS)) {
                if (Files.isRegularFile(target, LinkOption.NOFOLLOW_LINKS) && Files.mismatch(staged, target) == -1) {
                    return tool;
                }
                throw new BusinessException("TOOL_VERSION_EXISTS", "该版本已存在，请递增版本后再上传");
            }
            Files.move(staged, target);
            return tool;
        } catch (IOException ex) {
            throw invalid("无法读取或保存工具 ZIP，请检查压缩包和存储目录");
        } finally {
            if (staged != null) {
                try {
                    Files.deleteIfExists(staged);
                } catch (IOException ignored) {
                    // Temporary files are excluded from the catalog.
                }
            }
        }
    }

    private Tool readPublishedFile(Path file) {
        try (var zip = new ZipFile(file.toFile())) {
            Tool tool = readManifest(zip);
            return path(tool).equals(file) ? tool : null;
        } catch (IOException | BusinessException ex) {
            return null;
        }
    }

    private Tool readManifest(ZipFile zip) throws IOException {
        var manifest = zip.getEntry("manifest.json");
        if (manifest == null || manifest.isDirectory()) {
            throw invalid("ZIP 根目录缺少 manifest.json");
        }
        try (var input = zip.getInputStream(manifest)) {
            byte[] bytes = input.readNBytes(MAX_MANIFEST_BYTES + 1);
            if (bytes.length > MAX_MANIFEST_BYTES) throw invalid("manifest.json 超过 64 KB");
            var json = mapper.readTree(bytes);
            String code = json.path("toolCode").asText("");
            String version = json.path("version").asText("");
            String name = json.path("name").asText("");
            String description = json.path("description").asText("");
            String entry = json.path("entry").asText("");
            if (!"tool".equals(json.path("pluginType").asText()) || json.has("gameCode")
                    || json.hasNonNull("backendPlugin") || !validCode(code) || !validVersion(version)
                    || name.isBlank() || name.length() > 100 || description.length() > 512) {
                throw invalid("工具清单中的类型、编号、名称、版本或简介无效");
            }
            if (!entry.matches("(?:[a-zA-Z0-9_-][a-zA-Z0-9_.-]*/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\\.html?")
                    || zip.getEntry(entry) == null || zip.getEntry(entry).isDirectory()) {
                throw invalid("工具包缺少有效的 HTML 入口文件");
            }
            if (json.has("capabilities")) {
                var capabilities = json.path("capabilities");
                var seen = new HashSet<String>();
                if (!capabilities.isArray() || capabilities.size() > 2) throw invalid("工具能力列表无效");
                for (var item : capabilities) {
                    String capability = item.asText("");
                    if (!Set.of("classroomRoster", "localStorage").contains(capability) || !seen.add(capability)) {
                        throw invalid("工具能力列表包含未知或重复的能力");
                    }
                }
            }
            return new Tool(code, name, description, version, entry);
        } catch (JacksonException ex) {
            throw invalid("manifest.json 不是有效的 JSON");
        }
    }

    private void validateContents(ZipFile zip) throws IOException {
        if (zip.size() > MAX_ENTRIES) throw invalid("ZIP 包含过多文件");
        var entries = zip.entries();
        var seen = new HashSet<String>();
        byte[] buffer = new byte[8192];
        long total = 0;
        while (entries.hasMoreElements()) {
            var item = entries.nextElement();
            String name = item.getName().replaceFirst("/$", "");
            if (name.isEmpty() || name.startsWith("/") || name.contains("\\") || name.contains(":")
                    || Arrays.stream(name.split("/", -1)).anyMatch(part ->
                    part.isEmpty() || part.equals(".") || part.equals("..") || part.endsWith(" ") || part.endsWith("."))
                    || !seen.add(name.toLowerCase(Locale.ROOT))) {
                throw invalid("ZIP 包含非法路径或重复文件");
            }
            try (var input = zip.getInputStream(item)) {
                CRC32 crc = new CRC32();
                int count;
                while ((count = input.read(buffer)) != -1) {
                    total += count;
                    if (total > MAX_UNCOMPRESSED_BYTES) throw invalid("ZIP 解压大小超过 512 MB");
                    crc.update(buffer, 0, count);
                }
                if (crc.getValue() != item.getCrc()) throw invalid("ZIP 文件校验失败");
            }
        }
    }

    private static String fileName(String code, String version) {
        return code + "-" + version + ".zip";
    }

    private static boolean validCode(String code) {
        return code.matches(CODE_PATTERN) && !code.matches("con|prn|aux|nul|com[0-9]|lpt[0-9]");
    }

    private static boolean validVersion(String version) {
        return version.length() <= 32 && version.matches(VERSION_PATTERN);
    }

    private static int compareVersions(String first, String second) {
        String[] a = first.split("\\.");
        String[] b = second.split("\\.");
        for (int i = 0; i < a.length; i++) {
            int result = new BigInteger(a[i]).compareTo(new BigInteger(b[i]));
            if (result != 0) return result;
        }
        return first.compareTo(second);
    }

    private static BusinessException invalid(String message) {
        return new BusinessException("INVALID_TOOL_PACKAGE", message);
    }

    public record Tool(String toolCode, String name, String description, String version, String entry) { }
}
