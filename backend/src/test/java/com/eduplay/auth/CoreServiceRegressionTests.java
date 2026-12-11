package com.eduplay.auth;

import com.eduplay.common.BusinessException;
import com.eduplay.game.PluginPlayTicketService;
import com.eduplay.settings.SettingsService;
import com.eduplay.student.StudentService;
import com.eduplay.user.AppUser;
import com.eduplay.user.AppUserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class CoreServiceRegressionTests {

    @Autowired
    private StudentService studentService;

    @Autowired
    private AppUserRepository userRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private SettingsService settingsService;

    @Autowired
    private PluginPlayTicketService ticketService;

    @Autowired
    private MockMvc mockMvc;

    @AfterEach
    void tearDown() {
        AuthContext.clear();
    }

    private AppUser loginTeacher() {
        AppUser teacher = new AppUser();
        teacher.setUsername("t_" + UUID.randomUUID().toString().substring(0, 8));
        teacher.setNickname("测试老师");
        teacher.setRole("TEACHER");
        teacher.setStatus("ACTIVE");
        teacher.setPasswordHash(passwordEncoder.encode("pass1234"));
        AppUser saved = userRepository.save(teacher);
        AuthContext.set(saved);
        return saved;
    }

    @Test
    void adjustPointsIsIdempotentAndSearchRespectsBothClassAndKeyword() {
        loginTeacher();
        var s1 = studentService.addStudent(new StudentService.AddStudentRequest("张小明", "01", "一班", 10));
        studentService.addStudent(new StudentService.AddStudentRequest("张小华", "02", "二班", 10));

        String reqId = UUID.randomUUID().toString();
        studentService.adjustPoints(s1.id(), new StudentService.AdjustPointsRequest(5, "课堂发言", reqId));
        // 相同 requestId 重放不应重复加分
        var afterReplay = studentService.adjustPoints(s1.id(), new StudentService.AdjustPointsRequest(5, "课堂发言", reqId));
        assertThat(afterReplay.totalPoints()).isEqualTo(15);

        // 同时传 keyword 和 className 应同时生效
        var filtered = studentService.listStudents("张小", "一班");
        assertThat(filtered).hasSize(1);
        assertThat(filtered.get(0).name()).isEqualTo("张小明");
    }

    @Test
    void importInvalidExcelReturnsBusinessExceptionInsteadOf500() {
        loginTeacher();
        MockMultipartFile fakeExcel = new MockMultipartFile(
                "file",
                "fake.xlsx",
                "application/octet-stream",
                "not-a-real-excel-file".getBytes(StandardCharsets.UTF_8)
        );
        assertThatThrownBy(() -> studentService.importStudents(fakeExcel))
                .isInstanceOfSatisfying(BusinessException.class,
                        ex -> assertThat(ex.getCode()).isEqualTo("INVALID_EXCEL"));
    }

    @Test
    void settingsRejectsNestedDirWithoutCreatingOrphanFolder(@TempDir Path tempDir) {
        Path current = settingsService.getPluginInstallDir();
        Path nested = current.resolve("nested-should-not-exist-" + UUID.randomUUID());
        assertThatThrownBy(() -> settingsService.changePluginInstallDir(nested.toString()))
                .isInstanceOf(BusinessException.class);
        assertThat(Files.exists(nested)).isFalse();
    }

    @Test
    void playTicketReusesStableTokenAndRevokesCleanly() {
        var first = ticketService.issue(99L, "demo_game", "1.0.0");
        var second = ticketService.issue(99L, "demo_game", "1.0.0");
        assertThat(second.ticket()).isEqualTo(first.ticket());
        assertThat(ticketService.require(first.ticket(), "demo_game", "1.0.0")).isEqualTo(99L);

        ticketService.revoke(99L, "demo_game");
        assertThatThrownBy(() -> ticketService.require(first.ticket(), "demo_game", "1.0.0"))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    void internalShutdownRejectsMissingToken() throws Exception {
        mockMvc.perform(post("/api/v1/internal/shutdown"))
                .andExpect(status().isForbidden());
    }
}
