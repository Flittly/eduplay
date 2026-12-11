package com.eduplay.game;

import com.eduplay.common.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/store/installations")
public class PluginUsageController {
    private final PluginUsageService usage;

    public PluginUsageController(PluginUsageService usage) {
        this.usage = usage;
    }

    @PutMapping
    public ApiResponse<Void> report(@Valid @RequestBody Installations request) {
        usage.reportInstallations(request.clientId(), request.games(), request.tools());
        return ApiResponse.ok(null);
    }

    public record Installations(
            @NotBlank @Pattern(regexp = "[a-f0-9]{32}") String clientId,
            @NotNull @Size(max = 1000) List<@NotBlank @Size(max = 64) String> games,
            @NotNull @Size(max = 1000) List<@NotBlank @Size(max = 64) String> tools
    ) { }
}
