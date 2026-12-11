package com.eduplay.admin;

import com.eduplay.auth.AuthContext;
import com.eduplay.common.BusinessException;
import com.eduplay.common.FieldLimits;
import com.eduplay.common.NotFoundException;
import com.eduplay.game.GamePackage;
import com.eduplay.game.GamePackageRepository;
import com.eduplay.game.GameProduct;
import com.eduplay.game.GameProductTag;
import com.eduplay.game.GameProductTagRepository;
import com.eduplay.game.GameProductRepository;
import com.eduplay.game.GameTag;
import com.eduplay.game.GameTagRepository;
import com.eduplay.game.PluginPackageService;
import com.eduplay.game.UserEntitlementRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.Instant;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.zip.ZipOutputStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

@Service
public class AdminGameService {

    private final GameProductRepository gameProductRepository;
    private final GamePackageRepository packageRepository;
    private final UserEntitlementRepository entitlementRepository;
    private final PluginPackageService pluginPackageService;
    private final GameTagRepository tagRepository;
    private final GameProductTagRepository productTagRepository;
    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    public AdminGameService(
            GameProductRepository gameProductRepository,
            GamePackageRepository packageRepository,
            UserEntitlementRepository entitlementRepository,
            PluginPackageService pluginPackageService,
            GameTagRepository tagRepository,
            GameProductTagRepository productTagRepository
    ) {
        this.gameProductRepository = gameProductRepository;
        this.packageRepository = packageRepository;
        this.entitlementRepository = entitlementRepository;
        this.pluginPackageService = pluginPackageService;
        this.tagRepository = tagRepository;
        this.productTagRepository = productTagRepository;
    }

    @Transactional(readOnly = true)
    public List<GameResponse> listGames() {
        AuthContext.requireAdmin();
        return gameProductRepository.findAll().stream()
                .sorted(Comparator.comparing(GameProduct::getId))
                .map(this::toResponse)
                .toList();
    }

    @Transactional
    public GameResponse createGame(CreateGameRequest request) {
        AuthContext.requireAdmin();
        // 下面三个字段直接进 varchar 列。不在这里拦长度，就变成一条没有原因的 500
        String gameCode = FieldLimits.requireText(
                "游戏代码", request.gameCode(), FieldLimits.GAME_CODE);
        if (gameProductRepository.findByGameCode(gameCode).isPresent()) {
            throw new BusinessException("GAME_CODE_EXISTS", "游戏代码已存在");
        }

        GameProduct product = new GameProduct();
        product.setGameCode(gameCode);
        product.setName(FieldLimits.requireText("名称", request.name(), FieldLimits.NAME));
        FieldLimits.check("简介", request.description(), FieldLimits.DESCRIPTION);
        product.setDescription(request.description());
        product.setPriceCents(request.priceCents() == null ? 0 : request.priceCents());
        if (request.accessMode() != null) {
            product.setAccessMode(validateAccessMode(request.accessMode()));
        }
        product.setStatus("DRAFT");
        product.setVersion("0.0.0");
        product.setEntry(gameCode);
        gameProductRepository.save(product);
        return toResponse(product);
    }

    @Transactional
    public GameResponse updateStatus(
            Long gameId,
            String status
    ) {
        AuthContext.requireAdmin();
        GameProduct product = gameProductRepository.findById(gameId)
                .orElseThrow(() -> new NotFoundException("游戏不存在"));
        String normalized = status == null ? "" : status.trim().toUpperCase(Locale.ROOT);
        if (!"DRAFT".equals(normalized) && !"ACTIVE".equals(normalized)) {
            throw new BusinessException("INVALID_STATUS", "状态只能是 DRAFT 或 ACTIVE");
        }
        product.setStatus(normalized);
        gameProductRepository.save(product);
        return toResponse(product);
    }

    @Transactional
    public GameResponse updateAccessMode(Long gameId, String accessMode) {
        AuthContext.requireAdmin();
        GameProduct product = gameProductRepository.findById(gameId)
                .orElseThrow(() -> new NotFoundException("游戏不存在"));
        product.setAccessMode(validateAccessMode(accessMode));
        return toResponse(product);
    }

    private String validateAccessMode(String accessMode) {
        String normalized = accessMode == null ? "" : accessMode.trim().toUpperCase(Locale.ROOT);
        if (!List.of("FREE", "CODE").contains(normalized)) {
            throw new BusinessException("INVALID_ACCESS_MODE", "获取方式只能是免费下载或兑换后下载");
        }
        return normalized;
    }

    @Transactional
    public GameResponse uploadPackage(
            String gameCode,
            MultipartFile file
    ) {
        AuthContext.requireAdmin();
        GameProduct product = gameProductRepository.findByGameCode(gameCode)
                .orElseThrow(() -> new NotFoundException("游戏不存在"));

        if (file.isEmpty()) {
            throw new BusinessException("EMPTY_FILE", "请选择插件包文件");
        }

        try {
            byte[] bytes = file.getBytes();
            ManifestInfo manifest = readManifest(bytes, gameCode);
            String packageName = sanitize(gameCode) + "-" + sanitizeVersion(manifest.version()) + ".zip";

            // 先写临时文件：下面任何一步失败，盘上原来的那一版真包都不会被动过
            Path staged = pluginPackageService.stagePackage(packageName, bytes);
            try {
                long size = bytes.length;
                String sha256 = pluginPackageService.computeSha256(staged);

                GamePackage gamePackage = packageRepository
                        .findByGameIdAndVersion(product.getId(), manifest.version())
                        .orElseGet(GamePackage::new);
                gamePackage.setGameId(product.getId());
                gamePackage.setVersion(manifest.version());
                gamePackage.setPackageName(packageName);
                gamePackage.setSha256(sha256);
                gamePackage.setSizeBytes(size);
                gamePackage.setStatus("PUBLISHED");
                // 用 saveAndFlush 把 UPDATE 推到 try 里执行：「列超长」这类约束
                // 若留到事务提交时才炸，异常就跑到这一层之外了
                packageRepository.saveAndFlush(gamePackage);

                product.setVersion(manifest.version());
                product.setName(manifest.name());
                if (manifest.description() != null) {
                    product.setDescription(manifest.description());
                }
                product.setEntry(manifest.entry() == null ? gameCode : manifest.entry());
                if (manifest.cover() != null && !manifest.cover().isBlank()) {
                    product.setCoverUrl("/api/v1/store/games/" + gameCode + "/cover");
                }
                gameProductRepository.saveAndFlush(product);
                syncManifestTags(product, manifest.tags());

                pluginPackageService.commitPackage(staged, packageName);
                return toResponse(product);
            } catch (RuntimeException ex) {
                pluginPackageService.discardPackage(staged);
                throw ex;
            }
        } catch (IOException ex) {
            throw new BusinessException("PACKAGE_READ_FAILED", "插件包读取失败");
        }
    }

    private ManifestInfo readManifest(byte[] bytes, String expectedGameCode)
            throws IOException {
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                if ("manifest.json".equals(entry.getName())) {
                    String content = new String(
                            zip.readAllBytes(),
                            StandardCharsets.UTF_8
                    );
                    JsonNode root = jsonMapper.readTree(content);
                    String gameCode = root.path("gameCode").asText();
                    String version = root.path("version").asText();
                    String name = root.path("name").asText();
                    if (!expectedGameCode.equals(gameCode)) {
                        throw new BusinessException(
                                "MANIFEST_MISMATCH",
                                "插件包中的 gameCode 与游戏不匹配"
                        );
                    }
                    if (version.isBlank() || name.isBlank()) {
                        throw new BusinessException(
                                "INVALID_MANIFEST",
                                "manifest.json 缺少 version 或 name"
                        );
                    }
                    String description = root.path("description").asText(null);
                    String entryPath = root.path("entry").asText(null);
                    // 上限在数据库那一侧（varchar(n)）。不在这里拦，就只能等数据库
                    // 拒收整条 UPDATE —— 报错还会被兜底处理器压成「服务器内部错误」。
                    // 放在 savePackage 之前，连临时文件都不会产生。
                    FieldLimits.check("名称", name, FieldLimits.NAME);
                    FieldLimits.check("版本号", version, FieldLimits.VERSION);
                    FieldLimits.check("简介", description, FieldLimits.DESCRIPTION);
                    FieldLimits.check("入口文件", entryPath, FieldLimits.ENTRY);
                    return new ManifestInfo(
                            version,
                            name,
                            description,
                            entryPath,
                            root.path("cover").asText(null),
                            root.path("tags")
                    );
                }
                zip.closeEntry();
            }
        }
        throw new BusinessException("INVALID_PACKAGE", "插件包缺少 manifest.json");
    }

    private String sanitize(String value) {
        return value.replaceAll("[^a-zA-Z0-9_-]", "_");
    }

    private String sanitizeVersion(String version) {
        return version.replaceAll("[^a-zA-Z0-9._-]", "_");
    }

    private void syncManifestTags(GameProduct product, JsonNode tagsNode) {
        if (tagsNode == null || tagsNode.isMissingNode() || !tagsNode.isObject()) {
            return;
        }
        productTagRepository.deleteByGameId(product.getId());

        Map<String, String> categoryMapping = Map.of(
                "grades", "GRADE",
                "textbooks", "TEXTBOOK",
                "topics", "TOPIC",
                "other", "OTHER"
        );
        categoryMapping.forEach((key, category) -> {
            JsonNode values = tagsNode.path(key);
            if (!values.isArray()) {
                return;
            }
            values.forEach(value -> {
                String name = value.asText("").trim();
                if (name.isBlank()) {
                    return;
                }
                String code = category + "_" + name.replaceAll("\\s+", "_").toUpperCase(Locale.ROOT);
                GameTag tag = tagRepository.findByCode(code).orElseGet(() -> {
                    GameTag created = new GameTag();
                    created.setCategory(category);
                    created.setCode(code);
                    created.setName(name);
                    created.setStatus("ACTIVE");
                    created.setSortOrder((int) tagRepository.count());
                    created.setCreatedAt(Instant.now());
                    return tagRepository.save(created);
                });
                GameProductTag link = new GameProductTag();
                link.setGameId(product.getId());
                link.setTagId(tag.getId());
                link.setCreatedAt(Instant.now());
                productTagRepository.save(link);
            });
        });
    }

    @Transactional(readOnly = true)
    public ExportedPackage exportTaggedPackage(String gameCode)
            throws IOException {
        AuthContext.requireAdmin();
        GameProduct product = gameProductRepository.findByGameCode(gameCode)
                .orElseThrow(() -> new NotFoundException("游戏不存在"));
        GamePackage latest = packageRepository
                .findLatestByGameId(product.getId())
                .orElseThrow(() -> new BusinessException("PACKAGE_NOT_FOUND", "插件包不存在"));

        byte[] original = Files.readAllBytes(
                pluginPackageService.resolvePackage(latest)
        );
        byte[] bytes = rewriteManifestWithTags(original, product.getId());
        return new ExportedPackage(bytes, exportedFileName(gameCode, latest));
    }

    /**
     * 导出包文件名，与入库包名（{@code gameCode-version.zip}）同源，末尾加 {@code -tagged}
     * 表示 manifest 里已写入标签。
     *
     * <p>由服务端命名而不是前端拼：导出的字节来自 {@code findLatestByGameId}
     * 选出的那个包，前端手上的 {@code game.version}（= 最近一次上传的 manifest 版本）在版本号
     * 字符串排序与上传顺序不一致时并不等于它，前端拼会拼出与内容不符的版本号。
     */
    private String exportedFileName(String gameCode, GamePackage gamePackage) {
        String base = sanitize(gameCode);
        String version = gamePackage.getVersion();
        if (version == null || version.isBlank()) {
            return base + "-tagged.zip";
        }
        return base + "-" + sanitizeVersion(version) + "-tagged.zip";
    }

    private byte[] rewriteManifestWithTags(byte[] original, Long gameId)
            throws IOException {
        List<ZipEntryData> entries = new ArrayList<>();
        byte[] manifestBytes = null;

        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(original))) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                byte[] data = zip.readAllBytes();
                if ("manifest.json".equals(entry.getName())) {
                    manifestBytes = data;
                } else {
                    entries.add(new ZipEntryData(entry.getName(), data));
                }
                zip.closeEntry();
            }
        }
        if (manifestBytes == null) {
            throw new BusinessException("INVALID_PACKAGE", "插件包缺少 manifest.json");
        }

        ObjectNode manifest = (ObjectNode) jsonMapper.readTree(manifestBytes);
        ObjectNode tags = jsonMapper.createObjectNode();
        List<GameTag> gameTags = productTagRepository.findByGameId(gameId).stream()
                .map(link -> tagRepository.findById(link.getTagId()).orElse(null))
                .filter(Objects::nonNull)
                .toList();

        putTagGroup(tags, "grades", gameTags, "GRADE");
        putTagGroup(tags, "textbooks", gameTags, "TEXTBOOK");
        putTagGroup(tags, "topics", gameTags, "TOPIC");
        putTagGroup(tags, "other", gameTags, "OTHER");
        manifest.set("tags", tags);

        ByteArrayOutputStream output = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(output)) {
            zip.putNextEntry(new ZipEntry("manifest.json"));
            zip.write(jsonMapper.writeValueAsBytes(manifest));
            zip.closeEntry();
            for (ZipEntryData item : entries) {
                zip.putNextEntry(new ZipEntry(item.name()));
                zip.write(item.bytes());
                zip.closeEntry();
            }
        }
        return output.toByteArray();
    }

    private void putTagGroup(
            ObjectNode target,
            String field,
            List<GameTag> tags,
            String category
    ) {
        ArrayNode array = jsonMapper.createArrayNode();
        tags.stream()
                .filter(tag -> category.equals(tag.getCategory()))
                .forEach(tag -> array.add(tag.getName()));
        target.set(field, array);
    }

    private record ZipEntryData(String name, byte[] bytes) {
    }

    private GameResponse toResponse(GameProduct product) {
        return new GameResponse(
                product.getId(),
                product.getGameCode(),
                product.getName(),
                product.getDescription(),
                product.getPriceCents(),
                product.getAccessMode(),
                product.getStatus(),
                product.getVersion(),
                entitlementRepository.countByGameId(product.getId()),
                0,
                packageRepository.findByGameIdOrderByVersionDesc(product.getId()).size()
        );
    }

    private record ManifestInfo(
            String version,
            String name,
            String description,
            String entry,
            String cover,
            JsonNode tags
    ) {
    }

    /**
     * 导出结果：字节 + 服务端定下的下载文件名（含版本号），控制器只负责塞进
     * {@code Content-Disposition}。
     */
    public record ExportedPackage(byte[] bytes, String fileName) {
    }

    public record CreateGameRequest(
            String gameCode,
            String name,
            String description,
            Integer priceCents,
            String accessMode
    ) {
    }

    public record GameResponse(
            Long id,
            String gameCode,
            String name,
            String description,
            Integer priceCents,
            String accessMode,
            String status,
            String version,
            long entitlementCount,
            long installCount,
            long packageVersionCount
    ) {
    }
}
