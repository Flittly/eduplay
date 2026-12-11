package com.eduplay.admin;

import com.eduplay.common.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.util.List;

@RestController
@RequestMapping("/api/v1/admin/codes")
public class AdminCodeController {

    private final AdminCodeService codeService;

    public AdminCodeController(AdminCodeService codeService) {
        this.codeService = codeService;
    }

    @GetMapping
    public ApiResponse<List<AdminCodeService.CodeResponse>> list() {
        return ApiResponse.ok(codeService.listCodes());
    }

    @PostMapping("/generate")
    public ApiResponse<List<AdminCodeService.CodeResponse>> generate(
            @Valid @RequestBody GenerateRequest request
    ) {
        return ApiResponse.ok(codeService.generateCodes(
                request.productType() == null ? "GAME" : request.productType(),
                request.productCode() == null ? request.gameCode() : request.productCode(),
                request.count()
        ));
    }

    @PostMapping("/{code}/revoke")
    public ApiResponse<Void> revoke(@PathVariable String code) {
        codeService.revoke(code);
        return ApiResponse.ok();
    }

    @GetMapping("/export")
    public ResponseEntity<byte[]> export() {
        List<AdminCodeService.CodeResponse> codes = codeService.listCodes();
        StringBuilder csv = new StringBuilder("code,gameCode,status,usedBy,createdAt,productType,productCode\n");
        for (AdminCodeService.CodeResponse code : codes) {
            csv.append(code.code()).append(",")
                    .append(code.gameCode()).append(",")
                    .append(code.status()).append(",")
                    .append(code.usedBy() == null ? "" : code.usedBy()).append(",")
                    .append(code.createdAt() == null ? "" : code.createdAt())
                    .append(",").append(code.productType())
                    .append(",").append(code.productCode())
                    .append("\n");
        }
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("text/csv"));
        headers.setContentDisposition(ContentDisposition.attachment()
                .filename("activation-codes.csv", StandardCharsets.UTF_8)
                .build());
        return ResponseEntity.ok()
                .headers(headers)
                .body(csv.toString().getBytes(StandardCharsets.UTF_8));
    }

    public record GenerateRequest(
            @Size(max = 64)
            String gameCode,
            @Size(max = 16) String productType,
            @Size(max = 64) String productCode,
            @Min(value = 1, message = "数量不能少于1")
            @Max(value = 500, message = "数量不能超过500")
            int count
    ) {
    }
}
