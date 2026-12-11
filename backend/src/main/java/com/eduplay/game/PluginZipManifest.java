package com.eduplay.game;

import com.eduplay.common.BusinessException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

final class PluginZipManifest {
    private static final int MAX_MANIFEST_BYTES = 64 * 1024;
    private static final String CODE = "[a-z0-9][a-z0-9_-]{0,63}";
    private static final String VERSION = "[0-9]+(?:\\.[0-9]+){2}";

    private PluginZipManifest() {
    }

    static JsonNode readArchive(JsonMapper mapper, InputStream archive) throws IOException {
        try (ZipInputStream zip = new ZipInputStream(archive)) {
            byte[] buffer = new byte[8192];
            long scanned = 0;
            int entries = 0;
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                if (++entries > 20_000) {
                    break;
                }
                if ("manifest.json".equals(entry.getName()) && !entry.isDirectory()) {
                    return read(mapper, zip);
                }
                int count;
                while ((count = zip.read(buffer)) != -1) {
                    scanned += count;
                    if (scanned > 512L * 1024 * 1024) {
                        throw invalid("插件包解压后超过 512 MB");
                    }
                }
            }
        }
        throw invalid("ZIP 根目录缺少 manifest.json");
    }

    static JsonNode read(JsonMapper mapper, InputStream input) throws IOException {
        byte[] bytes = input.readNBytes(MAX_MANIFEST_BYTES + 1);
        if (bytes.length > MAX_MANIFEST_BYTES) {
            throw invalid("manifest.json 超过 64 KB");
        }
        try {
            JsonNode root = mapper.readTree(bytes);
            if (root != null && root.isObject()) {
                return root;
            }
        } catch (JacksonException ignored) {
            // Return a manifest error instead of the parser's internal details.
        }
        throw invalid("manifest.json 必须是有效的 JSON 对象");
    }

    static String kind(JsonNode root) {
        String kind = root.path("pluginType").asText("");
        if (!root.has("pluginType") && !root.path("gameCode").asText("").isBlank()
                && !root.has("toolCode")) {
            return "game";
        }
        if ("game".equals(kind) && !root.has("toolCode")) {
            return kind;
        }
        if ("tool".equals(kind) && !root.has("gameCode")) {
            return kind;
        }
        throw invalid("插件类型无效或互相冲突，请检查 manifest.json 中的 pluginType");
    }

    static Tool tool(JsonNode root) {
        if (!"tool".equals(kind(root))) {
            throw invalid("此 ZIP 是游戏插件包，无法作为工具安装");
        }
        String code = root.path("toolCode").asText("");
        String name = root.path("name").asText("");
        String description = root.path("description").asText("");
        String version = root.path("version").asText("");
        String entry = root.path("entry").asText("");
        if (!validCode(code) || name.isBlank() || name.length() > 100 || description.length() > 512
                || version.length() > 32 || !version.matches(VERSION)) {
            throw invalid("工具清单中的 toolCode、name、version 或 description 无效");
        }
        if (!entry.matches("(?:[a-zA-Z0-9_-][a-zA-Z0-9_.-]*/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\\.html?")) {
            throw invalid("工具入口 entry 必须是包内的相对 HTML 路径");
        }
        if (root.hasNonNull("backendPlugin")) {
            throw invalid("工具包仅支持网页资源");
        }
        List<String> capabilities = new ArrayList<>();
        if (root.has("capabilities")) {
            JsonNode declared = root.path("capabilities");
            if (!declared.isArray() || declared.size() > 2) {
                throw invalid("工具清单中的 capabilities 必须是受支持的能力列表");
            }
            for (JsonNode item : declared) {
                String capability = item.asText("");
                if (!List.of("classroomRoster", "localStorage").contains(capability) || capabilities.contains(capability)) {
                    throw invalid("工具清单包含未知或重复的 capability");
                }
                capabilities.add(capability);
            }
        }
        return new Tool(code, name, description, version, entry, List.copyOf(capabilities));
    }

    static boolean validCode(String code) {
        return code.matches(CODE) && !code.matches("(?i)CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9]");
    }

    static Path toolDirectory(Path parent, String toolCode) {
        if (!validCode(toolCode)) {
            throw invalid("工具编号无效");
        }
        return parent.resolve(toolCode);
    }

    static BusinessException invalid(String message) {
        return new BusinessException("INVALID_MANIFEST", message);
    }

    record Tool(String toolCode, String name, String description, String version, String entry,
                List<String> capabilities) {
    }
}
