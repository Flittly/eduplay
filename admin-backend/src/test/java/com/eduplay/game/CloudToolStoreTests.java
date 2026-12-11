package com.eduplay.game;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.json.JsonMapper;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:cloud_tools;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password="
})
@AutoConfigureMockMvc
class CloudToolStoreTests {
    private static final String ADMIN_TOOLS = "/api/v1/admin/tools";
    private static final String TOOLS = "/api/v1/store/tools";
    private static final String CODES = "/api/v1/admin/codes";
    private static final String LISTING = ADMIN_TOOLS + "/test-timer/listing";
    private static final String REDEEM = TOOLS + "/test-timer/redeem";
    private static final String DOWNLOAD = TOOLS + "/test-timer/1.2.0/package";

    @TempDir
    static Path directory;

    @DynamicPropertySource
    static void packagePaths(DynamicPropertyRegistry registry) {
        registry.add("eduplay.plugins.tool-package-dir", () -> directory.resolve("tools").toString());
        registry.add("eduplay.plugins.package-dir", () -> directory.resolve("games").toString());
        registry.add("EDUPLAY_ADMIN_PASSWORD", () -> "admin123");
    }

    @Autowired MockMvc mvc;
    @Autowired JsonMapper mapper;
    @Autowired PluginPackageService checksums;

    @Test
    void migratesExistingToolsAndBackfillsVersionMetadata(@TempDir Path legacyPackages) throws Exception {
        var dataSource = new DriverManagerDataSource(
                "jdbc:h2:mem:tool_products_upgrade;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1", "sa", "");
        Flyway.configure().dataSource(dataSource).locations("classpath:db/cloud").target("6").load().migrate();
        var jdbc = JdbcClient.create(dataSource);
        jdbc.sql("""
                insert into app_user(id, username, created_at, updated_at)
                values (1, 'legacy_teacher', current_timestamp, current_timestamp)
                """).update();
        jdbc.sql("""
                insert into tool_listing(tool_code, published_version, access_mode, active)
                values ('test-timer', '1.2.0', 'CODE', true)
                """).update();
        jdbc.sql("""
                insert into tool_entitlement(user_id, tool_code, granted_at)
                values (1, 'test-timer', current_timestamp)
                """).update();
        Flyway.configure().dataSource(dataSource).locations("classpath:db/cloud").load().migrate();

        var first = zip("1.2.0", true);
        var newer = zip("1.10.0", true);
        Files.write(legacyPackages.resolve("test-timer-1.2.0.zip"), first.getBytes());
        Files.write(legacyPackages.resolve("test-timer-1.10.0.zip"), newer.getBytes());
        var registry = new ToolPackageRegistry(new ToolPackageCatalog(legacyPackages.toString(), mapper), checksums, jdbc);
        registry.run(null);
        registry.run(null);

        assertEquals(2L, jdbc.sql("select count(*) from tool_package").query(Long.class).single());
        assertEquals(1L, jdbc.sql("select count(*) from tool_entitlement where tool_code = 'test-timer'")
                .query(Long.class).single());
        assertEquals("Test Timer", jdbc.sql("""
                select name from tool_product
                where active = true and access_mode = 'CODE' and published_version = '1.2.0'
                """).query(String.class).single());

        var approved = registry.require("test-timer", "1.2.0");
        assertEquals(first.getSize(), approved.sizeBytes());
        assertEquals(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(first.getBytes())),
                approved.sha256());
        assertEquals("test-timer-1.2.0.zip", jdbc.sql("""
                select package_name from tool_package where tool_code = 'test-timer' and version = '1.2.0'
                """).query(String.class).single());
    }

    @Test
    void publishesRedeemsDownloadsAndUnpublishesTools() throws Exception {
        String admin = token("/api/v1/admin/login", "admin", "admin123");
        String teacher = token("/api/v1/auth/local/register", "tool_teacher", "teacher123");
        String other = token("/api/v1/auth/local/register", "other_teacher", "teacher123");

        var first = zip("1.2.0", true);
        mvc.perform(multipart(ADMIN_TOOLS + "/packages").file(first).header("Authorization", teacher))
                .andExpect(status().isForbidden());
        mvc.perform(multipart(ADMIN_TOOLS + "/packages").file(zip("2.0.0", false)).header("Authorization", admin))
                .andExpect(status().isBadRequest());
        mvc.perform(multipart(ADMIN_TOOLS + "/packages").file(first).header("Authorization", admin))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.toolCode").value("test-timer"));
        var newer = zip("1.10.0", true);
        mvc.perform(multipart(ADMIN_TOOLS + "/wrong-tool/packages").file(newer).header("Authorization", admin))
                .andExpect(status().isBadRequest());
        String export = ADMIN_TOOLS + "/test-timer/1.10.0/package/export";
        mvc.perform(get(export).header("Authorization", admin)).andExpect(status().isNotFound());
        mvc.perform(multipart(ADMIN_TOOLS + "/test-timer/packages").file(newer).header("Authorization", admin))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value("1.10.0"));
        mvc.perform(get(export).header("Authorization", teacher)).andExpect(status().isForbidden());
        mvc.perform(get(export).header("Authorization", admin))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", containsString("test-timer-1.10.0.zip")))
                .andExpect(content().bytes(newer.getBytes()));
        mvc.perform(get(ADMIN_TOOLS).header("Authorization", admin))
                .andExpect(jsonPath("$.data[0].versions[0]").value("1.10.0"));
        mvc.perform(get(TOOLS).header("Authorization", teacher)).andExpect(jsonPath("$.data").isEmpty());

        publish(admin, "1.2.0", "CODE");
        mvc.perform(get(export).header("Authorization", admin)).andExpect(content().bytes(newer.getBytes()));
        mvc.perform(get(TOOLS).header("Authorization", teacher))
                .andExpect(jsonPath("$.data[0].owned").value(false))
                .andExpect(jsonPath("$.data[0].version").value("1.2.0"));
        mvc.perform(get(DOWNLOAD).header("Authorization", teacher)).andExpect(status().is4xxClientError());

        String revoked = generate(admin);
        mvc.perform(post(CODES + "/" + revoked + "/revoke").header("Authorization", admin))
                .andExpect(status().isOk());
        mvc.perform(post(REDEEM).header("Authorization", teacher)
                        .contentType(MediaType.APPLICATION_JSON).content(codeBody(revoked)))
                .andExpect(status().is4xxClientError());

        String code = generate(admin);
        mvc.perform(post("/api/v1/store/redeem").header("Authorization", teacher)
                        .contentType(MediaType.APPLICATION_JSON).content(codeBody(code)))
                .andExpect(status().is4xxClientError());
        mvc.perform(post(REDEEM).header("Authorization", teacher)
                        .contentType(MediaType.APPLICATION_JSON).content(codeBody(code)))
                .andExpect(status().isOk());
        mvc.perform(post(REDEEM).header("Authorization", other)
                        .contentType(MediaType.APPLICATION_JSON).content(codeBody(code)))
                .andExpect(status().is4xxClientError());
        mvc.perform(get(CODES + "/export").header("Authorization", admin))
                .andExpect(content().string(containsString("TOOL,test-timer")));
        mvc.perform(get(TOOLS).header("Authorization", teacher))
                .andExpect(jsonPath("$.data[0].owned").value(true));
        mvc.perform(get(DOWNLOAD).header("Authorization", teacher))
                .andExpect(status().isOk()).andExpect(content().bytes(first.getBytes()));
        mvc.perform(get(DOWNLOAD).header("Authorization", other)).andExpect(status().is4xxClientError());

        publish(admin, "1.10.0", "CODE");
        mvc.perform(get(TOOLS + "/test-timer/1.10.0/package").header("Authorization", teacher)).andExpect(status().isOk());
        mvc.perform(get(DOWNLOAD).header("Authorization", teacher)).andExpect(status().is4xxClientError());
        mvc.perform(delete(LISTING).header("Authorization", admin)).andExpect(status().isOk());
        mvc.perform(get(TOOLS + "/test-timer/1.10.0/package").header("Authorization", teacher)).andExpect(status().is4xxClientError());
        mvc.perform(get(TOOLS).header("Authorization", teacher)).andExpect(jsonPath("$.data").isEmpty());

        publish(admin, "1.2.0", "FREE");
        mvc.perform(get(DOWNLOAD).header("Authorization", other)).andExpect(status().isOk());
        mvc.perform(get(DOWNLOAD).header("Authorization", other)).andExpect(status().isOk());
        mvc.perform(get(DOWNLOAD).header("Authorization", teacher)).andExpect(status().isOk());

        String snapshot = """
                {"clientId":"11111111111111111111111111111111","games":[],"tools":["test-timer","test-timer"]}
                """;
        reportInstallations(teacher, snapshot);
        reportInstallations(teacher, snapshot);
        mvc.perform(get(ADMIN_TOOLS).header("Authorization", admin))
                .andExpect(jsonPath("$.data[0].acquiredCount").value(2))
                .andExpect(jsonPath("$.data[0].installCount").value(1));

        reportInstallations(teacher, snapshot.replace("[\"test-timer\",\"test-timer\"]", "[]"));
        mvc.perform(get(ADMIN_TOOLS).header("Authorization", admin))
                .andExpect(jsonPath("$.data[0].acquiredCount").value(2))
                .andExpect(jsonPath("$.data[0].installCount").value(0));
    }

    @Test
    void switchesGameAccessWithoutChangingExistingRedemptions() throws Exception {
        String admin = token("/api/v1/admin/login", "admin", "admin123");
        String teacher = token("/api/v1/auth/local/register", "game_teacher", "teacher123");
        String other = token("/api/v1/auth/local/register", "game_guest", "teacher123");
        String games = "/api/v1/admin/games";
        String storeGames = "/api/v1/store/games";
        String download = storeGames + "/access-demo/package";

        var created = mvc.perform(post(games).header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"gameCode":"access-demo","name":"Access Demo","priceCents":990}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.accessMode").value("CODE"))
                .andReturn().getResponse().getContentAsString();
        String game = games + "/" + mapper.readTree(created).path("data").path("id").asLong();
        String access = game + "/access-mode";
        mvc.perform(multipart(games + "/access-demo/packages").file(zip("""
                {"gameCode":"access-demo","name":"Access Demo","version":"1.0.0","entry":"index.html"}
                """, true, "game.zip")).header("Authorization", admin)).andExpect(status().isOk());
        mvc.perform(patch(game + "/status").header("Authorization", admin)
                .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"ACTIVE\"}"))
                .andExpect(status().isOk());

        updateGameAccess(access, teacher, "FREE").andExpect(status().isForbidden());
        updateGameAccess(access, admin, "OTHER").andExpect(status().isBadRequest());
        mvc.perform(get(download).header("Authorization", teacher))
                .andExpect(jsonPath("$.code").value("ENTITLEMENT_REQUIRED"));

        var issued = mvc.perform(post(CODES + "/generate").header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"productType":"GAME","productCode":"access-demo","count":1}
                                """))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String redeemCode = mapper.readTree(issued).path("data").get(0).path("code").asText();
        mvc.perform(post("/api/v1/store/redeem").header("Authorization", teacher)
                        .contentType(MediaType.APPLICATION_JSON).content(codeBody(redeemCode)))
                .andExpect(status().isOk());

        updateGameAccess(access, admin, "FREE").andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("ACTIVE"))
                .andExpect(jsonPath("$.data.accessMode").value("FREE"));
        mvc.perform(get(storeGames).header("Authorization", other))
                .andExpect(jsonPath("$.data[?(@.gameCode == 'access-demo')].accessMode").value(org.hamcrest.Matchers.contains("FREE")))
                .andExpect(jsonPath("$.data[?(@.gameCode == 'access-demo')].owned").value(org.hamcrest.Matchers.contains(false)));
        mvc.perform(get(download).header("Authorization", other))
                .andExpect(status().isOk()).andExpect(content().contentType(MediaType.APPLICATION_OCTET_STREAM));

        mvc.perform(get(download).header("Authorization", other)).andExpect(status().isOk());
        reportInstallations(other, """
                {"clientId":"22222222222222222222222222222222","games":["access-demo","unknown"],"tools":[]}
                """);
        mvc.perform(get(games).header("Authorization", admin))
                .andExpect(jsonPath("$.data[?(@.gameCode == 'access-demo')].acquiredCount").value(org.hamcrest.Matchers.contains(2)))
                .andExpect(jsonPath("$.data[?(@.gameCode == 'access-demo')].installCount").value(org.hamcrest.Matchers.contains(1)));

        updateGameAccess(access, admin, "CODE").andExpect(status().isOk());
        mvc.perform(get(download).header("Authorization", other))
                .andExpect(jsonPath("$.code").value("ENTITLEMENT_REQUIRED"));
        mvc.perform(get(download).header("Authorization", teacher)).andExpect(status().isOk());
    }

    private void reportInstallations(String teacher, String snapshot) throws Exception {
        mvc.perform(put("/api/v1/store/installations").header("Authorization", teacher)
                        .contentType(MediaType.APPLICATION_JSON).content(snapshot))
                .andExpect(status().isOk());
    }

    private ResultActions updateGameAccess(
            String path, String auth, String accessMode
    ) throws Exception {
        return mvc.perform(patch(path).header("Authorization", auth).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(mapper.createObjectNode().put("accessMode", accessMode))));
    }

    private String token(String path, String username, String password) throws Exception {
        var credentials = mapper.createObjectNode().put("username", username).put("password", password);
        var response = mvc.perform(post(path).contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(credentials)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return "Bearer " + mapper.readTree(response).path("data").path("token").asText();
    }

    private void publish(String admin, String version, String mode) throws Exception {
        var listing = mapper.createObjectNode().put("version", version).put("accessMode", mode);
        mvc.perform(put(LISTING).header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(listing)))
                .andExpect(status().isOk());
    }

    private String generate(String admin) throws Exception {
        var response = mvc.perform(post(CODES + "/generate").header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"productType":"TOOL","productCode":"test-timer","count":1}
                                """))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data[0].productType").value("TOOL"))
                .andReturn().getResponse().getContentAsString();
        return mapper.readTree(response).path("data").get(0).path("code").asText();
    }

    private String codeBody(String code) {
        return mapper.writeValueAsString(mapper.createObjectNode().put("code", code));
    }

    private MockMultipartFile zip(String version, boolean entry) throws IOException {
        String manifest = """
                {"pluginType":"tool","toolCode":"test-timer","name":"Test Timer",
                 "version":"%s","entry":"index.html"}
                """.formatted(version);
        return zip(manifest, entry, "timer.zip");
    }

    private MockMultipartFile zip(String manifest, boolean entry, String filename) throws IOException {
        var bytes = new ByteArrayOutputStream();
        try (var zip = new ZipOutputStream(bytes)) {
            zip.putNextEntry(new ZipEntry("manifest.json"));
            zip.write(manifest.getBytes(StandardCharsets.UTF_8));
            zip.closeEntry();
            if (entry) {
                zip.putNextEntry(new ZipEntry("index.html"));
                zip.write("<p>Test Timer</p>".getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();
            }
        }
        return new MockMultipartFile("file", filename, "application/zip", bytes.toByteArray());
    }
}
