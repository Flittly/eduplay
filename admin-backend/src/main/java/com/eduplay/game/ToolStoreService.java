package com.eduplay.game;

import com.eduplay.auth.AuthContext;
import com.eduplay.common.BusinessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.stream.Collectors;

@Service
public class ToolStoreService {
    private final ToolPackageCatalog packages;
    private final ToolListingRepository listings;
    private final ActivationCodeRepository codes;
    private final JdbcClient jdbc;

    public ToolStoreService(ToolPackageCatalog packages, ToolListingRepository listings,
                            ActivationCodeRepository codes, JdbcClient jdbc) {
        this.packages = packages;
        this.listings = listings;
        this.codes = codes;
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public List<AdminTool> listAdminTools() {
        AuthContext.requireAdmin();
        var available = packages.list().stream()
                .collect(Collectors.groupingBy(ToolPackageCatalog.Tool::toolCode));
        var settings = listings.findAll().stream()
                .collect(Collectors.toMap(ToolListing::getToolCode, item -> item));
        var toolCodes = new HashSet<>(available.keySet());
        toolCodes.addAll(settings.keySet());
        return toolCodes.stream().map(code -> {
            var versions = available.getOrDefault(code, List.of());
            var listing = settings.get(code);
            return new AdminTool(code, versions.isEmpty() ? code : versions.getFirst().name(),
                    versions.stream().map(ToolPackageCatalog.Tool::version).toList(),
                    listing == null ? null : listing.getPublishedVersion(),
                    listing == null ? "FREE" : listing.getAccessMode(),
                    listing != null && listing.isActive());
        }).sorted(Comparator.comparing(AdminTool::toolCode)).toList();
    }

    public ToolPackageCatalog.Tool upload(MultipartFile file) {
        AuthContext.requireAdmin();
        return packages.save(file);
    }

    @Transactional
    public void publish(String code, String version, String accessMode) {
        AuthContext.requireAdmin();
        if (!List.of("FREE", "CODE").contains(accessMode)) {
            throw new BusinessException("INVALID_ACCESS_MODE", "请选择免费或兑换码");
        }
        var tool = packages.require(code, version);
        var listing = listings.lockByCode(code).orElseGet(ToolListing::new);
        listing.setToolCode(tool.toolCode());
        listing.setPublishedVersion(tool.version());
        listing.setAccessMode(accessMode);
        listing.setActive(true);
        listings.save(listing);
    }

    @Transactional
    public void unpublish(String code) {
        AuthContext.requireAdmin();
        var listing = listings.lockByCode(code).orElseThrow(ToolStoreService::unavailable);
        listing.setActive(false);
    }

    @Transactional(readOnly = true)
    public List<StoreTool> listStoreTools() {
        Long userId = AuthContext.requireTeacher().getId();
        var entitlements = jdbc.sql("select tool_code from tool_entitlement where user_id = :user")
                .param("user", userId).query(String.class).set();
        return listings.findByActiveTrueOrderByToolCode().stream().map(listing -> {
            var tool = packages.find(listing.getToolCode(), listing.getPublishedVersion());
            return tool == null ? null : new StoreTool(tool.toolCode(), tool.name(), tool.description(),
                    tool.version(), tool.entry(), listing.getAccessMode(),
                    "FREE".equals(listing.getAccessMode()) || entitlements.contains(tool.toolCode()));
        }).filter(Objects::nonNull).toList();
    }

    @Transactional(readOnly = true)
    public Path download(String code, String version) {
        Long userId = AuthContext.requireTeacher().getId();
        var listing = listings.findById(code).filter(ToolListing::isActive)
                .filter(item -> item.getPublishedVersion().equals(version))
                .orElseThrow(ToolStoreService::unavailable);
        if ("CODE".equals(listing.getAccessMode()) && !hasEntitlement(userId, code)) {
            throw new BusinessException("ENTITLEMENT_REQUIRED", "请先兑换该工具再下载");
        }
        return packages.path(packages.require(code, version));
    }

    @Transactional
    public void redeem(String toolCode, String rawCode) {
        Long userId = AuthContext.requireTeacher().getId();
        var listing = listings.lockByCode(toolCode).filter(ToolListing::isActive)
                .orElseThrow(ToolStoreService::unavailable);
        if (!"CODE".equals(listing.getAccessMode())) {
            throw new BusinessException("REDEEM_NOT_REQUIRED", "此工具可直接下载");
        }
        packages.require(toolCode, listing.getPublishedVersion());
        var code = codes.lockByCode(rawCode.trim().toUpperCase(Locale.ROOT))
                .filter(item -> "TOOL".equals(item.getProductType()) && toolCode.equals(item.getGameCode()))
                .orElseThrow(() -> new BusinessException("INVALID_CODE", "兑换码与该工具不匹配"));
        if (!"UNUSED".equals(code.getStatus())) {
            throw new BusinessException("CODE_ALREADY_USED", "兑换码已被使用");
        }
        if (hasEntitlement(userId, toolCode)) {
            throw new BusinessException("ALREADY_OWNED", "你已经拥有该工具");
        }

        Instant now = Instant.now();
        jdbc.sql("insert into tool_entitlement(user_id, tool_code, granted_at) values (:user, :tool, :time)")
                .param("user", userId).param("tool", toolCode).param("time", Timestamp.from(now)).update();
        code.setStatus("USED");
        code.setUsedByUserId(userId);
        code.setUsedAt(now);
    }

    private boolean hasEntitlement(Long userId, String toolCode) {
        return jdbc.sql("select 1 from tool_entitlement where user_id = :user and tool_code = :tool")
                .param("user", userId).param("tool", toolCode).query(Integer.class).optional().isPresent();
    }

    private static BusinessException unavailable() {
        return new BusinessException("TOOL_NOT_PUBLISHED", "该工具版本尚未上架或已下架");
    }

    public record AdminTool(String toolCode, String name, List<String> versions, String publishedVersion,
                            String accessMode, boolean active) { }
    public record StoreTool(String toolCode, String name, String description, String version, String entry,
                            String accessMode, boolean owned) { }
}
