package com.eduplay.cloudproxy;

import com.eduplay.settings.SettingsService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Profile;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Enumeration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 云端商城反向代理：
 * 使用 JDK HttpClient 实现流式转发、原生支持 PATCH、显式禁止自动重定向以透传 Location，
 * 并将上游超时与连接异常映射为 504 / 502，避免堆内存整包缓冲和连接泄漏。
 */
@RestController
@RequestMapping("/cloud-api")
@Profile("local")
public class CloudApiProxyController {

    private static final Logger log = LoggerFactory.getLogger(CloudApiProxyController.class);

    private static final Set<String> FORWARD_REQUEST_HEADERS = Set.of(
            "authorization",
            "content-type",
            "accept"
    );

    private static final Set<String> FORWARD_RESPONSE_HEADERS = Set.of(
            "location",
            "set-cookie",
            "www-authenticate",
            "retry-after",
            "content-disposition",
            "etag",
            "last-modified",
            "cache-control",
            "content-language"
    );

    private static final Set<String> BODY_METHODS = Set.of("POST", "PUT", "PATCH", "DELETE");

    private final SettingsService settingsService;
    private final HttpClient httpClient;

    public CloudApiProxyController(SettingsService settingsService) {
        this.settingsService = settingsService;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
    }

    @RequestMapping("/**")
    public void proxy(
            HttpServletRequest request,
            HttpServletResponse response
    ) throws IOException {
        String path = request.getRequestURI().substring("/cloud-api".length());
        String query = request.getQueryString();
        String target = settingsService.getCloudBaseUrl()
                + path
                + (query == null || query.isBlank() ? "" : "?" + query);

        String method = request.getMethod().toUpperCase(Locale.ROOT);
        boolean mayHaveBody = BODY_METHODS.contains(method)
                && (request.getContentLengthLong() != 0 || request.getHeader("Transfer-Encoding") != null);

        HttpRequest.BodyPublisher bodyPublisher = mayHaveBody
                ? HttpRequest.BodyPublishers.ofInputStream(() -> {
                    try {
                        return request.getInputStream();
                    } catch (IOException ex) {
                        throw new IllegalStateException("读取代理请求体失败", ex);
                    }
                })
                : HttpRequest.BodyPublishers.noBody();

        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create(target))
                .timeout(Duration.ofSeconds(60))
                .method(method, bodyPublisher);

        Enumeration<String> headerNames = request.getHeaderNames();
        while (headerNames != null && headerNames.hasMoreElements()) {
            String headerName = headerNames.nextElement();
            if (FORWARD_REQUEST_HEADERS.contains(headerName.toLowerCase(Locale.ROOT))) {
                Enumeration<String> values = request.getHeaders(headerName);
                while (values.hasMoreElements()) {
                    builder.header(headerName, values.nextElement());
                }
            }
        }

        HttpResponse<InputStream> upstream;
        try {
            upstream = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofInputStream());
        } catch (HttpTimeoutException ex) {
            log.warn("云端接口超时: {} {}", method, target);
            writeProxyError(response, HttpServletResponse.SC_GATEWAY_TIMEOUT, "CLOUD_TIMEOUT", "云端服务响应超时，请稍后重试");
            return;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            writeProxyError(response, HttpServletResponse.SC_BAD_GATEWAY, "CLOUD_INTERRUPTED", "云端请求被中断");
            return;
        } catch (IOException | IllegalArgumentException ex) {
            log.warn("云端接口不可达: {} {} -> {}", method, target, ex.getMessage());
            writeProxyError(response, HttpServletResponse.SC_BAD_GATEWAY, "CLOUD_UNAVAILABLE", "无法连接云端服务，请检查网络或云端地址配置");
            return;
        }

        try (InputStream input = upstream.body()) {
            response.setStatus(upstream.statusCode());
            upstream.headers().firstValue("content-type").ifPresent(response::setContentType);
            for (Map.Entry<String, List<String>> header : upstream.headers().map().entrySet()) {
                String name = header.getKey();
                if (name == null || header.getValue() == null) {
                    continue;
                }
                if (!FORWARD_RESPONSE_HEADERS.contains(name.toLowerCase(Locale.ROOT))) {
                    continue;
                }
                for (String value : header.getValue()) {
                    response.addHeader(name, value);
                }
            }
            if (input != null) {
                input.transferTo(response.getOutputStream());
            }
            response.getOutputStream().flush();
        }
    }

    private static void writeProxyError(
            HttpServletResponse response,
            int status,
            String code,
            String message
    ) throws IOException {
        if (response.isCommitted()) {
            return;
        }
        response.setStatus(status);
        response.setContentType("application/json;charset=UTF-8");
        String json = "{\"success\":false,\"code\":\"" + code + "\",\"message\":\"" + message + "\",\"data\":null}";
        response.getOutputStream().write(json.getBytes(StandardCharsets.UTF_8));
        response.getOutputStream().flush();
    }
}
