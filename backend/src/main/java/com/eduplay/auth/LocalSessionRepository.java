package com.eduplay.auth;

import com.eduplay.user.AppUser;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;

public interface LocalSessionRepository extends JpaRepository<LocalSession, Long> {

    Optional<LocalSession> findByToken(String token);

    void deleteByToken(String token);

    /**
     * 让某个用户的**全部**会话立即失效。
     *
     * <p>改密、重置密码、禁用账号时必须调用：token 是永久有效的，只改密码不删会话，
     * 旧 token 依旧能一直用到天荒地老 —— 管理端的「重置密码」等于没生效。
     */
    void deleteByUserId(Long userId);

    /**
     * 一次查询同时校验 token 并取出用户（会话 + 用户两张表）。
     *
     * <p>每个带鉴权的前端 API 请求都会走到这里（入口是 {@code AuthFilter}），
     * 用 join 一次取出，比「先查会话、再查用户」少一次数据库往返。
     * 过期判断放在 SQL 里，语义与 {@link AuthService#requireUserByToken} 保持一致。
     *
     * <p>注意：{@code /api/v1/plugin/**}（游戏资源）<b>不</b>走这里 —— 它被排除在
     * {@code AuthFilter} 之外（iframe 里的资源请求不会带 Authorization），
     * 由 {@code PluginPlayTicketService} 的纯内存票据校验，不查库。
     */
    @Query("select u from LocalSession s, AppUser u"
            + " where u.id = s.userId and s.token = :token and s.expiresAt > :now")
    Optional<AppUser> findUserByToken(@Param("token") String token, @Param("now") Instant now);
}

