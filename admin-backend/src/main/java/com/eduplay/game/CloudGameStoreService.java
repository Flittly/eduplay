package com.eduplay.game;

import com.eduplay.auth.AuthContext;
import com.eduplay.common.BusinessException;
import com.eduplay.user.AppUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

@Service
public class CloudGameStoreService {

    private final GameProductRepository gameProductRepository;
    private final UserEntitlementRepository entitlementRepository;
    private final GamePackageRepository packageRepository;
    private final ActivationCodeRepository activationCodeRepository;
    private final PluginPackageService pluginPackageService;
    private final GameTagRepository tagRepository;
    private final GameProductTagRepository productTagRepository;
    private final PluginUsageService usage;
    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    public CloudGameStoreService(
            GameProductRepository gameProductRepository,
            UserEntitlementRepository entitlementRepository,
            GamePackageRepository packageRepository,
            ActivationCodeRepository activationCodeRepository,
            PluginPackageService pluginPackageService,
            GameTagRepository tagRepository,
            GameProductTagRepository productTagRepository,
            PluginUsageService usage
    ) {
        this.gameProductRepository = gameProductRepository;
        this.entitlementRepository = entitlementRepository;
        this.packageRepository = packageRepository;
        this.activationCodeRepository = activationCodeRepository;
        this.pluginPackageService = pluginPackageService;
        this.tagRepository = tagRepository;
        this.productTagRepository = productTagRepository;
        this.usage = usage;
    }

    @Transactional(readOnly = true)
    public List<CloudStoreGame> listStoreGames() {
        AppUser teacher = requireTeacher();
        List<GameProduct> products = gameProductRepository.findByStatusOrderByIdAsc("ACTIVE");
        List<UserEntitlement> entitlements =
                entitlementRepository.findByUserIdAndStatus(teacher.getId(), "ACTIVE");

        return products.stream()
                .map(game -> toStoreGame(game, entitlements))
                .toList();
    }

    @Transactional
    public RedeemResult redeemCode(String rawCode) {
        AppUser teacher = requireTeacher();
        String codeValue = rawCode == null ? "" : rawCode.trim().toUpperCase(Locale.ROOT);
        ActivationCode code = activationCodeRepository.lockByCode(codeValue)
                .filter(item -> "GAME".equals(item.getProductType()))
                .orElseThrow(() -> new BusinessException("INVALID_CODE", "激活码不存在"));

        if (!"UNUSED".equals(code.getStatus())) {
            throw new BusinessException("CODE_ALREADY_USED", "激活码已使用或已作废");
        }

        GameProduct game = gameProductRepository.findByGameCode(code.getGameCode())
                .orElseThrow(() -> new BusinessException("GAME_NOT_FOUND", "激活码对应游戏不存在"));

        UserEntitlement entitlement = entitlementRepository
                .findByUserIdAndGameId(teacher.getId(), game.getId())
                .map(existing -> {
                    if ("ACTIVE".equals(existing.getStatus())) {
                        throw new BusinessException(
                                "ALREADY_OWNED",
                                "你已经拥有该游戏，无需重复兑换"
                        );
                    }
                    return existing;
                })
                .orElseGet(() -> {
                    UserEntitlement created = new UserEntitlement();
                    created.setUserId(teacher.getId());
                    created.setGameId(game.getId());
                    return created;
                });

        entitlement.setSource("ACTIVATION_CODE");
        entitlement.setStatus("ACTIVE");
        entitlement.setGrantedAt(Instant.now());
        entitlementRepository.save(entitlement);

        code.setStatus("USED");
        code.setUsedByUserId(teacher.getId());
        code.setUsedAt(Instant.now());
        activationCodeRepository.save(code);

        return new RedeemResult(game.getGameCode(), game.getName(), "ACTIVE");
    }

    @Transactional
    public byte[] downloadPackage(String gameCode) {
        AppUser teacher = requireTeacher();
        GameProduct game = getGame(gameCode);
        boolean free = "FREE".equals(game.getAccessMode()) && "ACTIVE".equals(game.getStatus());
        if (!free) {
            UserEntitlement entitlement = entitlementRepository
                    .findByUserIdAndGameId(teacher.getId(), game.getId())
                    .orElseThrow(() -> new BusinessException(
                            "ENTITLEMENT_REQUIRED",
                            "请先兑换该游戏再下载"
                    ));
            if (!"ACTIVE".equals(entitlement.getStatus())) {
                throw new BusinessException("ENTITLEMENT_REQUIRED", "该游戏权益已失效");
            }
        }
        GamePackage gamePackage = packageRepository
                .findLatestByGameId(game.getId())
                .orElseThrow(() -> new BusinessException("PACKAGE_NOT_FOUND", "插件包不存在"));
        byte[] bytes;
        try {
            byte[] original = Files.readAllBytes(
                    pluginPackageService.resolvePackage(gamePackage)
            );
            bytes = rewriteWithTags(original, game.getId());
        } catch (Exception ex) {
            throw new BusinessException("PACKAGE_READ_FAILED", "插件包读取失败");
        }
        if (free) usage.recordFreeDownload("GAME", gameCode, teacher.getId());
        return bytes;
    }

    /**
     * 读取游戏封面：直接从最新已发布插件包 zip 内提取 manifest.cover 指向的文件，
     * 不落库、不额外占用存储（封面随包走）。未声明 cover 时按约定路径回退查找。
     * 公开接口（<img> 标签无法携带 token）。
     */
    @Transactional(readOnly = true)
    public CoverFile downloadCover(String gameCode) {
        GameProduct game = getGame(gameCode);
        GamePackage gamePackage = packageRepository
                .findLatestByGameId(game.getId())
                .orElseThrow(() -> new BusinessException("PACKAGE_NOT_FOUND", "插件包不存在"));
        try (ZipFile zipFile = new ZipFile(
                pluginPackageService.resolvePackage(gamePackage).toFile())) {
            String coverPath = null;
            ZipEntry manifestEntry = zipFile.getEntry("manifest.json");
            if (manifestEntry != null) {
                String content = new String(
                        zipFile.getInputStream(manifestEntry).readAllBytes(),
                        StandardCharsets.UTF_8
                );
                String cover = jsonMapper.readTree(content).path("cover").asText(null);
                if (cover != null && !cover.isBlank()) {
                    coverPath = cover;
                }
            }
            ZipEntry entry = coverPath == null ? null : zipFile.getEntry(coverPath);
            if (entry == null) {
                for (String candidate : new String[]{
                        "web/cover.svg", "web/cover.png", "cover.svg", "cover.png"
                }) {
                    entry = zipFile.getEntry(candidate);
                    if (entry != null) {
                        break;
                    }
                }
            }
            if (entry == null) {
                throw new BusinessException("COVER_NOT_FOUND", "插件包内没有封面文件");
            }
            byte[] bytes = zipFile.getInputStream(entry).readAllBytes();
            String name = entry.getName().toLowerCase(Locale.ROOT);
            String contentType = name.endsWith(".png") ? "image/png"
                    : name.endsWith(".jpg") || name.endsWith(".jpeg") ? "image/jpeg"
                    : name.endsWith(".webp") ? "image/webp"
                    : "image/svg+xml";
            return new CoverFile(bytes, contentType);
        } catch (BusinessException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new BusinessException("PACKAGE_READ_FAILED", "封面读取失败");
        }
    }

    private byte[] rewriteWithTags(byte[] original, Long gameId) throws Exception {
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
                .filter(tag -> "ACTIVE".equals(tag.getStatus()))
                .toList();
        putGroup(tags, "grades", gameTags, "GRADE");
        putGroup(tags, "textbooks", gameTags, "TEXTBOOK");
        putGroup(tags, "topics", gameTags, "TOPIC");
        putGroup(tags, "other", gameTags, "OTHER");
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

    private void putGroup(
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

    private CloudStoreGame toStoreGame(
            GameProduct game,
            List<UserEntitlement> entitlements
    ) {
        UserEntitlement entitlement = entitlements.stream()
                .filter(item -> item.getGameId().equals(game.getId()))
                .findFirst()
                .orElse(null);
        String latestVersion = packageRepository
                .findLatestByGameId(game.getId())
                .map(GamePackage::getVersion)
                .orElse(game.getVersion());

        boolean owned = entitlement != null && "ACTIVE".equals(entitlement.getStatus());
        return new CloudStoreGame(
                game.getId(),
                game.getGameCode(),
                game.getName(),
                game.getDescription(),
                game.getCoverUrl(),
                game.getPriceCents(),
                game.getAccessMode(),
                latestVersion,
                owned,
                owned ? entitlement.getSource() : null,
                false,
                null,
                false,
                tagsFor(game.getId())
        );
    }

    private List<TagItem> tagsFor(Long gameId) {
        return productTagRepository.findByGameId(gameId).stream()
                .map(link -> tagRepository.findById(link.getTagId()).orElse(null))
                .filter(Objects::nonNull)
                .filter(tag -> "ACTIVE".equals(tag.getStatus()))
                .sorted(Comparator.comparing(GameTag::getCategory)
                        .thenComparing(GameTag::getSortOrder))
                .map(tag -> new TagItem(tag.getCategory(), tag.getName()))
                .toList();
    }

    private AppUser requireTeacher() {
        return AuthContext.requireTeacher();
    }

    private GameProduct getGame(String gameCode) {
        return gameProductRepository.findByGameCode(gameCode)
                .orElseThrow(() -> new BusinessException("GAME_NOT_FOUND", "游戏不存在"));
    }

    public record CloudStoreGame(
            Long id,
            String gameCode,
            String name,
            String description,
            String coverUrl,
            Integer priceCents,
            String accessMode,
            String version,
            boolean owned,
            String entitlementSource,
            boolean installed,
            String installedVersion,
            boolean updateAvailable,
            List<TagItem> tags
    ) {
    }

    public record TagItem(
            String category,
            String name
    ) {
    }

    public record RedeemResult(
            String gameCode,
            String gameName,
            String status
    ) {
    }

    public record CoverFile(byte[] content, String contentType) {
    }
}
