package com.eduplay.game;

import com.eduplay.common.ApiResponse;
import com.eduplay.common.BusinessException;
import org.springframework.context.annotation.Profile;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.util.List;

@RestController
@RequestMapping("/api/v1")
@Profile("local")
public class ToolPluginController {
    private final ToolPluginService tools;
    private final GameStoreService games;
    private final JsonMapper mapper;

    public ToolPluginController(ToolPluginService tools, GameStoreService games, JsonMapper mapper) {
        this.tools = tools;
        this.games = games;
        this.mapper = mapper;
    }

    @PostMapping(value = "/store/plugins/import", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<ImportedPlugin> importPlugin(@RequestParam("file") MultipartFile file) {
        JsonNode manifest = readManifest(file);
        if ("tool".equals(PluginZipManifest.kind(manifest))) {
            var tool = tools.install(file, PluginZipManifest.tool(manifest));
            return ApiResponse.ok(new ImportedPlugin("tool", tool.toolCode(), tool.name(), tool.version()));
        }
        var game = games.importDownloadedPackage(file);
        return ApiResponse.ok(new ImportedPlugin("game", game.gameCode(), game.name(), game.installedVersion()));
    }

    @PostMapping(value = "/store/tools/{code}/{version}/package-install", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<PluginZipManifest.Tool> installTool(@PathVariable String code, @PathVariable String version,
                                                          @RequestParam("file") MultipartFile file) {
        var tool = PluginZipManifest.tool(readManifest(file));
        if (!code.equals(tool.toolCode()) || !version.equals(tool.version())) {
            throw PluginZipManifest.invalid("下载包中的工具编号或版本与商城不匹配");
        }
        return ApiResponse.ok(tools.install(file, tool));
    }

    @GetMapping("/me/tools")
    public ApiResponse<List<PluginZipManifest.Tool>> listTools() {
        return ApiResponse.ok(tools.list());
    }

    @DeleteMapping("/me/tools/{code}")
    public ApiResponse<Void> uninstallTool(@PathVariable String code) {
        tools.uninstall(code);
        return ApiResponse.ok();
    }

    @PostMapping("/me/tools/{code}/launch")
    public ApiResponse<ToolPluginService.Launch> launchTool(@PathVariable String code) {
        return ApiResponse.ok(tools.launch(code));
    }

    @CrossOrigin
    @GetMapping("/plugin/tools/{ticket}/{code}/{version}/{*path}")
    public ResponseEntity<Resource> content(@PathVariable String ticket, @PathVariable String code,
                                            @PathVariable String version, @PathVariable String path) {
        var file = tools.file(ticket, code, version, path);
        var resource = new FileSystemResource(file);
        String name = file.getFileName().toString();
        MediaType type = name.endsWith(".js") || name.endsWith(".mjs") ? MediaType.valueOf("text/javascript")
                : MediaTypeFactory.getMediaType(resource).orElse(MediaType.APPLICATION_OCTET_STREAM);
        return ResponseEntity.ok().contentType(type).cacheControl(CacheControl.noStore())
                .header("X-Content-Type-Options", "nosniff")
                .header("Referrer-Policy", "no-referrer")
                .header("Content-Security-Policy", "sandbox allow-scripts allow-downloads; "
                        + "default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' blob:; "
                        + "style-src 'self' 'unsafe-inline'; object-src 'none'; frame-src 'none'; "
                        + "base-uri 'none'; form-action 'none'")
                .body(resource);
    }

    private JsonNode readManifest(MultipartFile file) {
        if (file.isEmpty()) {
            throw new BusinessException("EMPTY_FILE", "请选择 ZIP 插件包");
        }
        try (var input = file.getInputStream()) {
            return PluginZipManifest.readArchive(mapper, input);
        } catch (IOException ex) {
            throw new BusinessException("PACKAGE_READ_FAILED", "无法读取 ZIP 插件包，请检查文件是否损坏");
        }
    }

    public record ImportedPlugin(String pluginType, String code, String name, String version) {
    }
}
