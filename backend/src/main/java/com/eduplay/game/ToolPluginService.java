package com.eduplay.game;

import com.eduplay.auth.AuthContext;
import com.eduplay.common.BusinessException;
import com.eduplay.settings.SettingsService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantReadWriteLock;
import java.util.zip.ZipFile;

@Service
@Profile("local")
public class ToolPluginService {
    private static final Logger log = LoggerFactory.getLogger(ToolPluginService.class);

    private final SettingsService settings;
    private final PluginPackageService packages;
    private final PluginPlayTicketService tickets;
    private final JsonMapper mapper;
    private final ReentrantReadWriteLock rwLock = new ReentrantReadWriteLock();
    private final Map<Path, PluginZipManifest.Tool> manifestCache = new ConcurrentHashMap<>();

    public ToolPluginService(SettingsService settings, PluginPackageService packages,
                             PluginPlayTicketService tickets, JsonMapper mapper) {
        this.settings = settings;
        this.packages = packages;
        this.tickets = tickets;
        this.mapper = mapper;
    }

    public PluginZipManifest.Tool install(MultipartFile upload,
                                          PluginZipManifest.Tool tool) {
        rwLock.writeLock().lock();
        try {
            Long uid = teacherId();
            Path target = toolRoot(uid, tool.toolCode());
            Path archive = null;
            try {
                archive = Files.createTempFile("eduplay-tool-", ".zip");
                upload.transferTo(archive);
                try (ZipFile zip = new ZipFile(archive.toFile())) {
                    if (zip.getEntry(tool.entry()) == null || zip.getEntry(tool.entry()).isDirectory()) {
                        throw PluginZipManifest.invalid("已识别为工具包，但缺少入口文件 " + tool.entry());
                    }
                }
                packages.installArchive(archive, target, staging -> {
                    if (!tool.equals(readInstalled(staging))
                            || !Files.isRegularFile(staging.resolve(tool.entry()))) {
                        throw PluginZipManifest.invalid("已识别为工具包，但清单或入口文件与 ZIP 内容不一致");
                    }
                });
                manifestCache.put(target, tool);
                tickets.revoke(uid, "tool:" + tool.toolCode());
                return tool;
            } catch (IOException ex) {
                log.warn("无法安装工具 {}", tool.toolCode(), ex);
                throw new BusinessException("TOOL_INSTALL_FAILED", "已识别为工具包，安装失败，请检查 ZIP 和磁盘空间");
            } finally {
                packages.discardPackage(archive);
            }
        } finally {
            rwLock.writeLock().unlock();
        }
    }

    public List<PluginZipManifest.Tool> list() {
        rwLock.readLock().lock();
        try {
            Path root = userRoot(teacherId());
            if (!Files.exists(root)) {
                return List.of();
            }
            try (var directories = Files.list(root)) {
                return directories.filter(path -> PluginZipManifest.validCode(path.getFileName().toString()))
                        .filter(path -> Files.isDirectory(path, LinkOption.NOFOLLOW_LINKS))
                        .map(this::readInstalledCached)
                        .filter(Objects::nonNull)
                        .sorted(Comparator.comparing(PluginZipManifest.Tool::name)
                                .thenComparing(PluginZipManifest.Tool::toolCode))
                        .toList();
            } catch (IOException ex) {
                throw new BusinessException("TOOL_LIST_FAILED", "无法读取本机工具目录");
            }
        } finally {
            rwLock.readLock().unlock();
        }
    }

    public void uninstall(String code) {
        rwLock.writeLock().lock();
        try {
            Long uid = teacherId();
            Path root = toolRoot(uid, code);
            manifestCache.remove(root);
            tickets.revoke(uid, "tool:" + code);
            if (Files.notExists(root)) {
                return;
            }
            try {
                Path removed = Files.move(root, root.resolveSibling(code + ".removed-" + UUID.randomUUID()));
                packages.deleteQuietly(removed);
            } catch (IOException ex) {
                throw new BusinessException("TOOL_UNINSTALL_FAILED", "工具卸载失败");
            }
        } finally {
            rwLock.writeLock().unlock();
        }
    }

    public Launch launch(String code) {
        rwLock.readLock().lock();
        try {
            Long userId = teacherId();
            PluginZipManifest.Tool tool = readInstalledCached(toolRoot(userId, code));
            if (tool == null) {
                throw new BusinessException("TOOL_NOT_INSTALLED", "此工具未安装或入口文件已丢失");
            }
            String ticket = tickets.issue(userId, "tool:" + code, tool.version()).ticket();
            return new Launch(tool, "/api/v1/plugin/tools/" + ticket + "/" + code + "/"
                    + tool.version() + "/" + tool.entry());
        } finally {
            rwLock.readLock().unlock();
        }
    }

    public Path file(String ticket, String code, String version, String relativePath) {
        rwLock.readLock().lock();
        try {
            Long userId = tickets.require(ticket, "tool:" + code, version);
            Path root = toolRoot(userId, code);
            PluginZipManifest.Tool tool = readInstalledCached(root);
            String relative = relativePath.startsWith("/") ? relativePath.substring(1) : relativePath;
            if (tool != null && version.equals(tool.version()) && !relative.contains(":")
                    && !relative.contains("\\")) {
                Path file = root.resolve(relative).normalize();
                if (file.startsWith(root) && Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) {
                    return file;
                }
            }
            throw new BusinessException("PLUGIN_FILE_NOT_FOUND", "工具资源不存在，请从工具箱重新打开");
        } finally {
            rwLock.readLock().unlock();
        }
    }

    private PluginZipManifest.Tool readInstalledCached(Path root) {
        PluginZipManifest.Tool cached = manifestCache.get(root);
        if (cached != null) {
            return cached;
        }
        PluginZipManifest.Tool loaded = readInstalled(root);
        if (loaded != null) {
            manifestCache.put(root, loaded);
        }
        return loaded;
    }

    private PluginZipManifest.Tool readInstalled(Path root) {
        try (var input = Files.newInputStream(root.resolve("manifest.json"))) {
            var tool = PluginZipManifest.tool(PluginZipManifest.read(mapper, input));
            if (Files.isRegularFile(root.resolve(tool.entry()), LinkOption.NOFOLLOW_LINKS)) {
                return tool;
            }
        } catch (IOException | BusinessException ex) {
            if (Files.exists(root)) {
                log.debug("无法读取已安装工具清单：{}", root, ex);
            }
        }
        return null;
    }

    private Path userRoot(Long userId) {
        return settings.getPluginInstallDir().resolve("tools").resolve(userId.toString());
    }

    private Path toolRoot(Long userId, String code) {
        return PluginZipManifest.toolDirectory(userRoot(userId), code);
    }

    private Long teacherId() {
        var user = AuthContext.requireUser();
        if (!"TEACHER".equals(user.getRole())) {
            throw new BusinessException("FORBIDDEN", "只有教师账号可以使用工具箱");
        }
        return user.getId();
    }

    public record Launch(PluginZipManifest.Tool tool, String url) {
    }
}
