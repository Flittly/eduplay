package com.eduplay.game;

import com.eduplay.auth.AuthContext;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class PluginUsageService {
    private final JdbcClient jdbc;

    public PluginUsageService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public void recordFreeDownload(String type, String code, Long userId) {
        jdbc.sql("""
                insert into plugin_free_download(product_type, product_code, user_id)
                values (:type, :code, :user) on duplicate key update user_id = user_id
                """).param("type", type).param("code", code).param("user", userId).update();
    }

    @Transactional
    public void reportInstallations(String client, List<String> games, List<String> tools) {
        Long userId = AuthContext.requireTeacher().getId();
        jdbc.sql("select id from app_user where id = :user for update")
                .param("user", userId).query(Long.class).single();
        jdbc.sql("delete from plugin_install_report where user_id = :user and client_id = :client")
                .param("user", userId).param("client", client).update();
        storeInstallations(userId, client, "GAME", games, "select game_code from game_product where game_code in (:codes)");
        storeInstallations(userId, client, "TOOL", tools, "select tool_code from tool_product where tool_code in (:codes)");
    }

    private void storeInstallations(Long userId, String client, String type, List<String> codes, String lookup) {
        if (codes.isEmpty()) return;
        Set<String> knownCodes = jdbc.sql(lookup).param("codes", codes).query(String.class).set();
        for (String code : knownCodes) {
            jdbc.sql("""
                    insert into plugin_install_report(user_id, client_id, product_type, product_code)
                    values (:user, :client, :type, :code)
                    """).param("user", userId).param("client", client).param("type", type)
                    .param("code", code).update();
        }
    }

    public Counts gameCounts(String code) {
        long acquired = jdbc.sql("""
                select count(*) from (
                    select e.user_id from user_entitlement e join game_product g on g.id = e.game_id
                    where g.game_code = :code and e.status = 'ACTIVE'
                    union
                    select user_id from plugin_free_download where product_type = 'GAME' and product_code = :code
                ) acquired
                """).param("code", code).query(Long.class).single();
        long installed = jdbc.sql("""
                select count(distinct client_id) from plugin_install_report
                where product_type = 'GAME' and product_code = :code
                """).param("code", code).query(Long.class).single();
        return new Counts(acquired, installed);
    }

    public Map<String, Counts> toolCounts() {
        return jdbc.sql("""
                select t.tool_code,
                    coalesce(a.acquired_count, 0) as acquired_count,
                    coalesce(i.install_count, 0) as install_count
                from tool_product t
                left join (
                    select tool_code, count(*) as acquired_count from (
                        select tool_code, user_id from tool_entitlement
                        union
                        select product_code, user_id from plugin_free_download where product_type = 'TOOL'
                    ) tool_acquisition group by tool_code
                ) a on a.tool_code = t.tool_code
                left join (
                    select product_code, count(distinct client_id) as install_count from plugin_install_report
                    where product_type = 'TOOL' group by product_code
                ) i on i.product_code = t.tool_code
                """).query((row, index) -> Map.entry(row.getString("tool_code"),
                        new Counts(row.getLong("acquired_count"), row.getLong("install_count"))))
                .list().stream().collect(java.util.stream.Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
    }

    public record Counts(long acquired, long installed) {
        public static final Counts ZERO = new Counts(0, 0);
    }
}
