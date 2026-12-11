package com.eduplay.admin;

import com.eduplay.user.AppUser;
import com.eduplay.user.AppUserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.util.HexFormat;

@Component
public class AdminBootstrapRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminBootstrapRunner.class);
    private static final SecureRandom RANDOM = new SecureRandom();

    private final AppUserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final String configuredPassword;

    public AdminBootstrapRunner(
            AppUserRepository userRepository,
            PasswordEncoder passwordEncoder,
            @Value("${EDUPLAY_ADMIN_PASSWORD:}") String configuredPassword
    ) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.configuredPassword = configuredPassword == null ? "" : configuredPassword.trim();
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (userRepository.existsByUsername("admin")) {
            return;
        }

        String rawPassword = configuredPassword;
        boolean generated = false;
        if (rawPassword.isEmpty()) {
            byte[] bytes = new byte[12];
            RANDOM.nextBytes(bytes);
            rawPassword = HexFormat.of().formatHex(bytes);
            generated = true;
        }

        AppUser admin = new AppUser();
        admin.setUsername("admin");
        admin.setNickname("超级管理员");
        admin.setUserType("ADMIN");
        admin.setRole("SUPER_ADMIN");
        admin.setStatus("ACTIVE");
        admin.setPasswordHash(passwordEncoder.encode(rawPassword));
        userRepository.save(admin);

        if (generated) {
            log.warn("未设置 EDUPLAY_ADMIN_PASSWORD，已为首次启动的云端管理员 admin 生成随机初始密码：{}（请尽快登录后修改或通过环境变量配置）", rawPassword);
        } else {
            log.info("已使用环境变量 EDUPLAY_ADMIN_PASSWORD 初始化云端管理员账号 admin");
        }
    }
}
