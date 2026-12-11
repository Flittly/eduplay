package com.eduplay.auth;

import com.eduplay.common.BusinessException;
import com.eduplay.settings.DataPortabilityController;
import com.eduplay.user.AppUser;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class DataPortabilityControllerTest {

    @TempDir
    Path dataDir;

    @AfterEach
    void clearPrincipal() {
        AuthContext.clear();
    }

    @Test
    void teacherCannotDownloadDatabaseOrDiagnostics() {
        loginAs("TEACHER");
        var controller = new DataPortabilityController(null, "test", "", dataDir.toString(), "7070");

        assertThatThrownBy(controller::exportData)
                .isInstanceOfSatisfying(BusinessException.class, ex -> assertThat(ex.getCode()).isEqualTo("FORBIDDEN"));
        assertThatThrownBy(controller::diagnose)
                .isInstanceOfSatisfying(BusinessException.class, ex -> assertThat(ex.getCode()).isEqualTo("FORBIDDEN"));
    }

    @Test
    void administratorCanExportAndReopenDatabaseSnapshot() throws IOException {
        loginAs("SUPER_ADMIN");
        String url = h2Url(dataDir.resolve("eduplay"));
        JdbcTemplate jdbc = jdbcTemplate(url);
        jdbc.execute("create table example (id integer)");
        jdbc.update("insert into example values (?)", 42);
        var controller = new DataPortabilityController(jdbc, "test", url, dataDir.toString(), "7070");

        var archive = unzipStreaming(controller.exportData());

        assertThat(archive).containsOnlyKeys("eduplay.mv.db", "如何恢复数据.txt");
        Files.write(dataDir.resolve("restored.mv.db"), archive.get("eduplay.mv.db"));
        assertThat(jdbcTemplate(h2Url(dataDir.resolve("restored")))
                .queryForObject("select id from example", Integer.class)).isEqualTo(42);
    }

    @Test
    void administratorCanDownloadDiagnosticsWithoutRawConnectionUrl() throws IOException {
        loginAs("SUPER_ADMIN");
        String url = h2Url(dataDir.resolve("eduplay"));
        JdbcTemplate jdbc = jdbcTemplate(url);
        jdbc.execute("create table example (id integer)");
        Files.writeString(dataDir.resolve("backend.log"), "test log line");
        var controller = new DataPortabilityController(jdbc, "test", url, dataDir.toString(), "7070");

        var archive = unzip(controller.diagnose());

        assertThat(archive).containsOnlyKeys("诊断报告.txt", "backend.log（最近200行）.txt");
        assertThat(new String(archive.get("诊断报告.txt"), UTF_8))
                .contains("类型：H2", "探针：正常", "example")
                .doesNotContain(url, "JVM 参数");
        assertThat(new String(archive.get("backend.log（最近200行）.txt"), UTF_8)).contains("test log line");
    }

    private static void loginAs(String role) {
        AppUser user = new AppUser();
        user.setRole(role);
        AuthContext.set(user);
    }

    private static String h2Url(Path file) {
        return "jdbc:h2:file:" + file.toString().replace('\\', '/') + ";DATABASE_TO_LOWER=TRUE";
    }

    private static JdbcTemplate jdbcTemplate(String url) {
        return new JdbcTemplate(new DriverManagerDataSource(url, "sa", ""));
    }

    private static Map<String, byte[]> unzipStreaming(ResponseEntity<StreamingResponseBody> response) throws IOException {
        assertThat(response.getHeaders().getCacheControl()).isEqualTo("no-store");
        assertThat(response.getBody()).isNotNull();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        response.getBody().writeTo(out);
        return unzipBytes(out.toByteArray());
    }

    private static Map<String, byte[]> unzip(ResponseEntity<byte[]> response) throws IOException {
        assertThat(response.getHeaders().getCacheControl()).isEqualTo("no-store");
        assertThat(response.getBody()).isNotNull();
        return unzipBytes(response.getBody());
    }

    private static Map<String, byte[]> unzipBytes(byte[] bytes) throws IOException {
        Map<String, byte[]> entries = new HashMap<>();
        try (var zip = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                entries.put(entry.getName(), zip.readAllBytes());
            }
        }
        return entries;
    }
}
