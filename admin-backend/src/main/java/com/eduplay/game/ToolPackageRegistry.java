package com.eduplay.game;

import com.eduplay.common.BusinessException;
import com.eduplay.common.NotFoundException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

@Service
public class ToolPackageRegistry implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(ToolPackageRegistry.class);
    private static final Comparator<Version> NEWEST_FIRST =
            (first, second) -> ToolPackageCatalog.compareVersions(second.manifest().version(), first.manifest().version());

    private final ToolPackageCatalog files;
    private final PluginPackageService checksums;
    private final JdbcClient jdbc;

    public ToolPackageRegistry(ToolPackageCatalog files, PluginPackageService checksums, JdbcClient jdbc) {
        this.files = files;
        this.checksums = checksums;
        this.jdbc = jdbc;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        for (var tool : files.list()) {
            try {
                Path path = files.path(tool);
                register(tool, Files.getLastModifiedTime(path).toInstant());
            } catch (IOException | BusinessException ex) {
                log.warn("无法登记工具包 {} v{}：{}", tool.toolCode(), tool.version(), ex.getMessage());
            }
        }
    }

    void register(ToolPackageCatalog.Tool tool, Instant createdAt) {
        Path path = files.path(tool);
        long size;
        try {
            size = Files.size(path);
        } catch (IOException ex) {
            throw new BusinessException("PACKAGE_READ_FAILED", "无法读取工具 ZIP");
        }
        String sha256 = checksums.computeSha256(path);

        jdbc.sql("""
                insert into tool_product(tool_code, name, description, access_mode, active)
                values (:code, :name, :description, 'FREE', false)
                on duplicate key update tool_code = tool_code
                """).param("code", tool.toolCode()).param("name", tool.name())
                .param("description", tool.description()).update();
        jdbc.sql("""
                insert into tool_package(tool_code, version, name, description, entry_path, package_name,
                                         sha256, size_bytes, created_at)
                values (:code, :version, :name, :description, :entry, :filename, :hash, :size, :time)
                on duplicate key update package_name = package_name
                """).param("code", tool.toolCode()).param("version", tool.version()).param("name", tool.name())
                .param("description", tool.description()).param("entry", tool.entry())
                .param("filename", path.getFileName().toString()).param("hash", sha256).param("size", size)
                .param("time", Timestamp.from(createdAt)).update();

        var saved = find(tool.toolCode(), tool.version()).orElseThrow();
        if (!sha256.equals(saved.sha256())) {
            throw new BusinessException("TOOL_VERSION_EXISTS", "该版本的工具 ZIP 与已登记文件不一致");
        }
        var latest = jdbc.sql("select * from tool_package where tool_code = :code")
                .param("code", tool.toolCode()).query(ToolPackageRegistry::readVersion)
                .list().stream().min(NEWEST_FIRST).orElseThrow().manifest();
        jdbc.sql("""
                update tool_product set name = :name, description = :description
                where tool_code = :code and published_version is null
                """).param("code", tool.toolCode()).param("name", latest.name())
                .param("description", latest.description()).update();
        jdbc.sql("""
                update tool_product set name = :name, description = :description
                where tool_code = :code and published_version = :version
                """).param("code", tool.toolCode()).param("version", tool.version())
                .param("name", saved.manifest().name()).param("description", saved.manifest().description()).update();
    }

    Map<String, List<Version>> availableVersions() {
        return jdbc.sql("select * from tool_package").query(ToolPackageRegistry::readVersion)
                .list().stream().filter(this::available).sorted(NEWEST_FIRST)
                .collect(Collectors.groupingBy(item -> item.manifest().toolCode()));
    }

    Optional<Version> find(String toolCode, String version) {
        if (version == null) return Optional.empty();
        return jdbc.sql("select * from tool_package where tool_code = :code and version = :version")
                .param("code", toolCode).param("version", version)
                .query(ToolPackageRegistry::readVersion).optional()
                .filter(item -> item.manifest().toolCode().equals(toolCode) && item.manifest().version().equals(version));
    }

    Version require(String code, String version) {
        return find(code, version).filter(this::available)
                .orElseThrow(() -> new NotFoundException("工具包不存在"));
    }

    boolean available(Version version) {
        var path = files.path(version.manifest());
        try {
            return Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS) && Files.size(path) == version.sizeBytes();
        } catch (IOException ex) {
            return false;
        }
    }

    Path resolve(Version version) {
        var path = files.path(version.manifest());
        if (!version.sha256().equals(checksums.computeSha256(path))) {
            throw new BusinessException("TOOL_PACKAGE_MISMATCH", "工具 ZIP 与登记的校验值不一致");
        }
        return path;
    }

    private static Version readVersion(ResultSet row, int index) throws SQLException {
        return new Version(new ToolPackageCatalog.Tool(row.getString("tool_code"), row.getString("name"),
                row.getString("description"), row.getString("version"), row.getString("entry_path")),
                row.getString("sha256"), row.getLong("size_bytes"));
    }

    record Version(ToolPackageCatalog.Tool manifest, String sha256, long sizeBytes) { }
}
