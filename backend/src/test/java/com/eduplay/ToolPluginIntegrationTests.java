package com.eduplay;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.json.JsonMapper;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:tool_plugins;MODE=MySQL;DATABASE_TO_LOWER=TRUE")
@AutoConfigureMockMvc
class ToolPluginIntegrationTests {
    @TempDir
    static Path directory;

    @DynamicPropertySource
    static void pluginPaths(DynamicPropertyRegistry properties) {
        properties.add("eduplay.plugins.install-dir", () -> directory.resolve("installed").toString());
        properties.add("eduplay.plugins.package-dir", () -> directory.resolve("packages").toString());
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    JsonMapper mapper;

    @Test
    void recognizesInstallsLaunchesUpdatesAndRemovesPlugins() throws Exception {
        String teacher = register("plugin_teacher");
        String otherTeacher = register("another_teacher");
        String importUrl = "/api/v1/store/plugins/import";

        mvc.perform(multipart(importUrl).file(zip(tool("1.0.0"), true)).header("Authorization", teacher))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.pluginType").value("tool"));
        mvc.perform(get("/api/v1/me/tools").header("Authorization", otherTeacher))
                .andExpect(jsonPath("$.data").isEmpty());
        mvc.perform(get("/api/v1/me/games").header("Authorization", teacher))
                .andExpect(jsonPath("$.data").isEmpty());

        String opening = mvc.perform(post("/api/v1/me/tools/test-timer/launch").header("Authorization", teacher))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.tool.capabilities[0]").value("classroomRoster"))
                .andReturn().getResponse().getContentAsString();
        String url = mapper.readTree(opening).path("data").path("url").asText();
        mvc.perform(get(url)).andExpect(status().isOk())
                .andExpect(content().string(containsString("timer.js")))
                .andExpect(header().string("Content-Security-Policy", containsString("sandbox allow-scripts")));
        mvc.perform(get(url.replace("index.html", "timer.js")).header("Origin", "null"))
                .andExpect(status().isOk()).andExpect(header().string("Access-Control-Allow-Origin", "*"));

        mvc.perform(multipart(importUrl).file(zip(tool("2.0.0"), false)).header("Authorization", teacher))
                .andExpect(status().isBadRequest());
        mvc.perform(get(url)).andExpect(status().isOk());
        mvc.perform(multipart("/api/v1/store/tools/test-timer/2.0.0/package-install")
                        .file(zip(tool("2.0.0"), true)).header("Authorization", teacher))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value("2.0.0"));
        mvc.perform(get(url)).andExpect(status().is4xxClientError());
        mvc.perform(delete("/api/v1/me/tools/test-timer").header("Authorization", teacher))
                .andExpect(status().isOk());
        mvc.perform(get("/api/v1/me/tools").header("Authorization", teacher))
                .andExpect(jsonPath("$.data").isEmpty());

        mvc.perform(multipart(importUrl).file(zip("""
                        {"type":"iframe","gameCode":"legacy_zip_test","name":"Legacy Game",
                         "version":"1.0.0","entry":"web/index.html"}
                        """, true)).header("Authorization", teacher))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.pluginType").value("game"));
        mvc.perform(get("/api/v1/me/games").header("Authorization", teacher))
                .andExpect(jsonPath("$.data[0].gameCode").value("legacy_zip_test"));
    }

    private String register(String username) throws Exception {
        String response = mvc.perform(post("/api/v1/auth/local/register").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username":"%s","password":"123456","nickname":"Test Teacher"}
                                """.formatted(username)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return "Bearer " + mapper.readTree(response).path("data").path("token").asText();
    }

    private String tool(String version) {
        return """
                {"pluginType":"tool","toolCode":"test-timer","name":"Test Timer",
                 "version":"%s","entry":"web/index.html","capabilities":["classroomRoster"]}
                """.formatted(version);
    }

    private MockMultipartFile zip(String manifest, boolean withEntry) throws IOException {
        var bytes = new ByteArrayOutputStream();
        try (var zip = new ZipOutputStream(bytes)) {
            write(zip, "manifest.json", manifest);
            if (withEntry) {
                write(zip, "web/index.html", "<script type=\"module\" src=\"timer.js\"></script>");
                write(zip, "web/timer.js", "export const seconds = 60;");
            }
        }
        return new MockMultipartFile("file", "example.zip", "application/zip", bytes.toByteArray());
    }

    private void write(ZipOutputStream zip, String name, String content) throws IOException {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(content.getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();
    }
}
