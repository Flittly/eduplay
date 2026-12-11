package com.eduplay.admin;

import com.eduplay.common.ApiResponse;
import com.eduplay.game.ToolPackageCatalog;
import com.eduplay.game.ToolStoreService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

@RestController
@RequestMapping("/api/v1/admin/tools")
public class AdminToolController {
    private final ToolStoreService tools;

    public AdminToolController(ToolStoreService tools) {
        this.tools = tools;
    }

    @GetMapping
    public ApiResponse<List<ToolStoreService.AdminTool>> list() {
        return ApiResponse.ok(tools.listAdminTools());
    }

    @PostMapping(value = "/packages", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<ToolPackageCatalog.Tool> upload(@RequestParam("file") MultipartFile file) {
        return ApiResponse.ok(tools.upload(null, file));
    }

    @PostMapping(value = "/{code}/packages", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<ToolPackageCatalog.Tool> uploadVersion(@PathVariable String code,
                                                             @RequestParam("file") MultipartFile file) {
        return ApiResponse.ok(tools.upload(code, file));
    }

    @GetMapping("/{code}/{version}/package/export")
    public ResponseEntity<Resource> export(@PathVariable String code, @PathVariable String version) {
        var file = tools.exportPackage(code, version);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM)
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(file.getFileName().toString()).build().toString())
                .body(new FileSystemResource(file));
    }

    @PutMapping("/{code}/listing")
    public ApiResponse<Void> publish(@PathVariable String code, @Valid @RequestBody Publish request) {
        tools.publish(code, request.version(), request.accessMode());
        return ApiResponse.ok();
    }

    @DeleteMapping("/{code}/listing")
    public ApiResponse<Void> unpublish(@PathVariable String code) {
        tools.unpublish(code);
        return ApiResponse.ok();
    }

    public record Publish(@NotBlank String version, @NotBlank String accessMode) { }
}
