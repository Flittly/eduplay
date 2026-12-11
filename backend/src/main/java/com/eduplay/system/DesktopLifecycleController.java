package com.eduplay.system;

import com.eduplay.common.ApiResponse;
import jakarta.annotation.PostConstruct;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 桌面端生命周期协作接口与父进程看门狗：
 * 1) 提供仅限本机且携带启动期随机令牌的优雅关闭端点，避免 Windows 下 TerminateProcess 硬杀导致 H2 未正常落盘；
 * 2) 当 Electron 宿主传入 --eduplay.parent-pid 时，定时监测父进程存活，防止宿主崩溃后 java.exe 残留为孤儿进程。
 */
@RestController
@RequestMapping("/api/v1/internal")
public class DesktopLifecycleController {

    private static final Logger log = LoggerFactory.getLogger(DesktopLifecycleController.class);

    private final ConfigurableApplicationContext context;
    private final String shutdownToken;
    private final long parentPid;
    private final AtomicBoolean shuttingDown = new AtomicBoolean(false);

    public DesktopLifecycleController(
            ConfigurableApplicationContext context,
            @Value("${eduplay.shutdown-token:}") String shutdownToken,
            @Value("${eduplay.parent-pid:-1}") long parentPid
    ) {
        this.context = context;
        this.shutdownToken = shutdownToken == null ? "" : shutdownToken.trim();
        this.parentPid = parentPid;
    }

    @PostConstruct
    void startParentWatchdog() {
        if (parentPid <= 0) {
            return;
        }
        Thread watchdog = new Thread(() -> {
            log.info("已启动桌面宿主看门狗，监控 parentPid={}", parentPid);
            while (!shuttingDown.get() && context.isActive()) {
                try {
                    Thread.sleep(3000L);
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                    return;
                }
                boolean alive = ProcessHandle.of(parentPid)
                        .map(ProcessHandle::isAlive)
                        .orElse(false);
                if (!alive) {
                    log.warn("检测到桌面宿主进程 parentPid={} 已退出，主动执行优雅关闭以防孤儿进程残留", parentPid);
                    triggerGracefulExit();
                    return;
                }
            }
        }, "eduplay-parent-watchdog");
        watchdog.setDaemon(true);
        watchdog.start();
    }

    @PostMapping("/shutdown")
    public ResponseEntity<ApiResponse<String>> shutdown(
            HttpServletRequest request,
            @RequestHeader(value = "X-EduPlay-Shutdown-Token", required = false) String token
    ) {
        if (shutdownToken.isEmpty()) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(ApiResponse.error("SHUTDOWN_DISABLED", "未启用内部优雅关闭端点"));
        }
        String remoteAddr = request.getRemoteAddr();
        if (!isLoopback(remoteAddr)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(ApiResponse.error("FORBIDDEN", "仅允许本机回环地址调用"));
        }
        if (token == null || !constantTimeEquals(shutdownToken, token)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(ApiResponse.error("INVALID_TOKEN", "关闭令牌无效"));
        }
        triggerGracefulExit();
        return ResponseEntity.ok(ApiResponse.ok("shutting down"));
    }

    private void triggerGracefulExit() {
        if (!shuttingDown.compareAndSet(false, true)) {
            return;
        }
        Thread closer = new Thread(() -> {
            try {
                Thread.sleep(80L);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
            int exitCode = SpringApplication.exit(context, () -> 0);
            System.exit(exitCode);
        }, "eduplay-graceful-shutdown");
        closer.setDaemon(false);
        closer.start();
    }

    private static boolean isLoopback(String remoteAddr) {
        return "127.0.0.1".equals(remoteAddr)
                || "::1".equals(remoteAddr)
                || "0:0:0:0:0:0:0:1".equals(remoteAddr);
    }

    private static boolean constantTimeEquals(String expected, String actual) {
        return MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.UTF_8),
                actual.getBytes(StandardCharsets.UTF_8)
        );
    }
}
