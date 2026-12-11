package com.eduplay.admin;

import com.eduplay.auth.AuthContext;
import com.eduplay.common.BusinessException;
import com.eduplay.game.ActivationCode;
import com.eduplay.game.ActivationCodeRepository;
import com.eduplay.game.GameProductRepository;
import com.eduplay.game.ToolStoreService;
import com.eduplay.user.AppUser;
import com.eduplay.user.AppUserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

@Service
public class AdminCodeService {

    private static final String ALPHABET =
            "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private final ActivationCodeRepository activationCodeRepository;
    private final AppUserRepository userRepository;
    private final GameProductRepository games;
    private final ToolStoreService tools;
    private final SecureRandom secureRandom = new SecureRandom();

    public AdminCodeService(
            ActivationCodeRepository activationCodeRepository,
            AppUserRepository userRepository,
            GameProductRepository games,
            ToolStoreService tools
    ) {
        this.activationCodeRepository = activationCodeRepository;
        this.userRepository = userRepository;
        this.games = games;
        this.tools = tools;
    }

    @Transactional(readOnly = true)
    public List<CodeResponse> listCodes() {
        AuthContext.requireAdmin();
        return activationCodeRepository.findAllByOrderByCreatedAtDesc().stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional
    public List<CodeResponse> generateCodes(
            String productType,
            String productCode,
            int count
    ) {
        AuthContext.requireAdmin();
        if (productCode == null || productCode.isBlank()) {
            throw new BusinessException("INVALID_PRODUCT", "请选择兑换码对应的商品");
        }
        if (count < 1 || count > 500) {
            throw new BusinessException("INVALID_COUNT", "单次生成数量应在1到500之间");
        }

        String codeValue = productCode.trim();
        boolean exists = switch (productType) {
            case "GAME" -> games.findByGameCode(codeValue).isPresent();
            case "TOOL" -> tools.listAdminTools().stream().anyMatch(tool ->
                    codeValue.equals(tool.toolCode()) && !tool.versions().isEmpty());
            default -> throw new BusinessException("INVALID_PRODUCT_TYPE", "商品类型必须是游戏或工具");
        };
        if (!exists) throw new BusinessException("PRODUCT_NOT_FOUND", "兑换码对应商品不存在");

        List<CodeResponse> created = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            ActivationCode code = new ActivationCode();
            code.setProductType(productType);
            code.setGameCode(codeValue);
            code.setCode(generateCode(productType, codeValue));
            code.setStatus("UNUSED");
            activationCodeRepository.save(code);
            created.add(toResponse(code));
        }
        return created;
    }

    @Transactional
    public void revoke(String value) {
        AuthContext.requireAdmin();
        var code = activationCodeRepository.lockByCode(value)
                .orElseThrow(() -> new BusinessException("INVALID_CODE", "兑换码不存在"));
        if ("USED".equals(code.getStatus())) {
            throw new BusinessException("CODE_ALREADY_USED", "已兑换的码无法作废");
        }
        code.setStatus("REVOKED");
    }

    private String generateCode(String productType, String productCode) {
        String base = productCode.split("[_-]", 2)[0];
        String prefix = "TOOL".equals(productType) ? "T-" : "";
        prefix += base.substring(0, Math.min(base.length(), 6)).toUpperCase(Locale.ROOT);
        return prefix + "-" + randomPart() + "-" + randomPart();
    }

    private String randomPart() {
        StringBuilder builder = new StringBuilder();
        for (int i = 0; i < 4; i++) {
            builder.append(ALPHABET.charAt(secureRandom.nextInt(ALPHABET.length())));
        }
        return builder.toString();
    }

    private CodeResponse toResponse(ActivationCode code) {
        String usedBy = null;
        if (code.getUsedByUserId() != null) {
            usedBy = userRepository.findById(code.getUsedByUserId())
                    .map(AppUser::getUsername)
                    .orElse(null);
        }
        return new CodeResponse(
                code.getId(),
                code.getCode(),
                code.getGameCode(),
                code.getProductType(),
                code.getGameCode(),
                code.getStatus(),
                usedBy,
                code.getUsedAt() == null ? null : code.getUsedAt().toString(),
                code.getCreatedAt() == null ? null : code.getCreatedAt().toString()
        );
    }

    public record CodeResponse(
            Long id,
            String code,
            String gameCode,
            String productType,
            String productCode,
            String status,
            String usedBy,
            String usedAt,
            String createdAt
    ) {
    }
}

