package com.lbt.telegram_learning_bot.web;

import com.lbt.telegram_learning_bot.service.MaintenanceModeService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.Optional;

@Component
@RequiredArgsConstructor
public class WebAuthInterceptor implements HandlerInterceptor {

    public static final String ATTR_PRINCIPAL = "lbt.web.principal";

    private final WebAuthService webAuthService;
    private final MaintenanceModeService maintenanceModeService;

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws Exception {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }

        String path = request.getRequestURI();
        if (!path.startsWith("/api/")) {
            return true;
        }

        Optional<WebAuthService.WebPrincipal> principalOpt =
                webAuthService.verifyBearerHeader(request.getHeader("Authorization"));
        principalOpt.ifPresent(p -> request.setAttribute(ATTR_PRINCIPAL, p));

        if (path.startsWith("/api/auth/") || path.equals("/api/health") || path.startsWith("/api/images/")) {
            return true;
        }

        if (principalOpt.isEmpty()) {
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            response.setContentType("application/json;charset=UTF-8");
            response.getWriter().write("{\"error\":\"Требуется авторизация\"}");
            return false;
        }

        WebAuthService.WebPrincipal principal = principalOpt.get();
        if (path.startsWith("/api/admin/")) {
            if (!principal.admin()) {
                response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                response.setContentType("application/json;charset=UTF-8");
                response.getWriter().write("{\"error\":\"Доступ разрешён только администратору\"}");
                return false;
            }
            return true;
        }

        if (maintenanceModeService.isMaintenance() && !principal.admin()) {
            response.setStatus(HttpServletResponse.SC_SERVICE_UNAVAILABLE);
            response.setContentType("application/json;charset=UTF-8");
            response.getWriter().write("{\"error\":\"Ведутся технические работы. Пожалуйста, зайдите позже.\",\"maintenance\":true}");
            return false;
        }

        return true;
    }
}
