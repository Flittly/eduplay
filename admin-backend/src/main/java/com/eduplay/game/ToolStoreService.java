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
import java.util.List;
import java.util.Locale;

@Service
public class ToolStoreService {
    private final ToolPackageCatalog packages;
    private final ToolPackageRegistry registry;
    private final ToolProductRepository products;
    private final ActivationCodeRepository codes;
    private final JdbcClient jdbc;
    private final PluginUsageService usage;

    public ToolStoreService(ToolPackageCatalog packages, ToolPackageRegistry registry, ToolProductRepository products,
                            ActivationCodeRepository codes, JdbcClient jdbc, PluginUsageService usage) {
        this.packages = packages;
        this.registry = registry;
        this.products = products;
        this.codes = codes;
        this.jdbc = jdbc;
        this.usage = usage;
    }

    @Transactional(readOnly = true)
    public List<AdminTool> listAdminTools() {
        AuthContext.requireAdmin();
        var available = registry.availableVersions();
        var usageCounts = usage.toolCounts();
        return products.findAll().stream().sorted(Comparator.comparing(ToolProduct::getToolCode)).map(product -> {
            String code = product.getToolCode();
            var versions = available.getOrDefault(code, List.of());
            var counts = usageCounts.getOrDefault(code, PluginUsageService.Counts.ZERO);
            return new AdminTool(code, product.getName().isBlank() ? code : product.getName(),
                    versions.stream().map(item -> item.manifest().version()).toList(), product.getPublishedVersion(),
                    product.getAccessMode(), product.isActive(), counts.acquired(), counts.installed());
        }).toList();
    }

    @Transactional
    public ToolPackageCatalog.Tool upload(String expectedCode, MultipartFile file) {
        AuthContext.requireAdmin();
        var tool = packages.save(expectedCode, file);
        registry.register(tool, Instant.now());
        return tool;
    }

    public Path exportPackage(String code, String version) {
        AuthContext.requireAdmin();
        return registry.resolve(registry.require(code, version));
    }

    @Transactional
    public void publish(String code, String version, String accessMode) {
        AuthContext.requireAdmin();
        if (!List.of("FREE", "CODE").contains(accessMode)) {
            throw new BusinessException("INVALID_ACCESS_MODE", "请选择免费或兑换码");
        }
        var tool = registry.require(code, version);
        registry.resolve(tool);
        var product = products.lockByCode(code).orElseThrow(ToolStoreService::unavailable);
        product.setName(tool.manifest().name());
        product.setDescription(tool.manifest().description());
        product.setPublishedVersion(version);
        product.setAccessMode(accessMode);
        product.setActive(true);
    }

    @Transactional
    public void unpublish(String code) {
        AuthContext.requireAdmin();
        var product = products.lockByCode(code).filter(item -> item.getPublishedVersion() != null)
                .orElseThrow(ToolStoreService::unavailable);
        product.setActive(false);
    }

    @Transactional(readOnly = true)
    public List<StoreTool> listStoreTools() {
        Long userId = AuthContext.requireTeacher().getId();
        var entitlements = jdbc.sql("select tool_code from tool_entitlement where user_id = :user")
                .param("user", userId).query(String.class).set();
        return products.findByActiveTrueOrderByToolCode().stream().flatMap(product ->
                registry.find(product.getToolCode(), product.getPublishedVersion()).filter(registry::available)
                        .stream().map(item -> new StoreTool(product.getToolCode(), product.getName(),
                                product.getDescription(), item.manifest().version(), item.manifest().entry(),
                                product.getAccessMode(),
                                "FREE".equals(product.getAccessMode()) || entitlements.contains(product.getToolCode())))
        ).toList();
    }

    @Transactional
    public Path download(String code, String version) {
        Long userId = AuthContext.requireTeacher().getId();
        var listing = products.findById(code).filter(ToolProduct::isActive)
                .filter(item -> version.equals(item.getPublishedVersion()))
                .orElseThrow(ToolStoreService::unavailable);
        if ("CODE".equals(listing.getAccessMode()) && !hasEntitlement(userId, code)) {
            throw new BusinessException("ENTITLEMENT_REQUIRED", "请先兑换该工具再下载");
        }
        var path = registry.resolve(registry.require(code, version));
        if ("FREE".equals(listing.getAccessMode())) usage.recordFreeDownload("TOOL", code, userId);
        return path;
    }

    @Transactional
    public void redeem(String toolCode, String rawCode) {
        Long userId = AuthContext.requireTeacher().getId();
        var listing = products.lockByCode(toolCode).filter(ToolProduct::isActive)
                .orElseThrow(ToolStoreService::unavailable);
        if (!"CODE".equals(listing.getAccessMode())) {
            throw new BusinessException("REDEEM_NOT_REQUIRED", "此工具可直接下载");
        }
        registry.require(toolCode, listing.getPublishedVersion());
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
                            String accessMode, boolean active, long acquiredCount, long installCount) { }
    public record StoreTool(String toolCode, String name, String description, String version, String entry,
                            String accessMode, boolean owned) { }
}
