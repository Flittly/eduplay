package com.eduplay.game;

import com.eduplay.common.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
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

import java.util.List;

@RestController
@RequestMapping("/api/v1/store/tools")
public class CloudToolStoreController {
    private final ToolStoreService tools;

    public CloudToolStoreController(ToolStoreService tools) {
        this.tools = tools;
    }

    @GetMapping
    public ApiResponse<List<ToolStoreService.StoreTool>> list() {
        return ApiResponse.ok(tools.listStoreTools());
    }

    @PostMapping("/{code}/redeem")
    public ApiResponse<Void> redeem(@PathVariable String code, @Valid @RequestBody Redeem request) {
        tools.redeem(code, request.code());
        return ApiResponse.ok();
    }

    @GetMapping("/{code}/{version}/package")
    public ResponseEntity<Resource> download(@PathVariable String code, @PathVariable String version) {
        var file = tools.download(code, version);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM)
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(file.getFileName().toString()).build().toString())
                .body(new FileSystemResource(file));
    }

    public record Redeem(@NotBlank @Size(max = 64) String code) { }
}
