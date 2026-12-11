package com.lbt.telegram_learning_bot.web;

import com.lbt.telegram_learning_bot.platform.Platform;
import com.lbt.telegram_learning_bot.service.AccountLinkService;
import com.lbt.telegram_learning_bot.service.MaintenanceModeService;
import com.lbt.telegram_learning_bot.web.dto.WebDtos.*;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class AuthController {

    private final WebAuthService webAuthService;
    private final AccountLinkService accountLinkService;
    private final MaintenanceModeService maintenanceModeService;

    @GetMapping("/health")
    public Map<String, Object> health() {
        return Map.of(
                "status", "ok",
                "maintenance", maintenanceModeService.isMaintenance()
        );
    }

    @GetMapping("/auth/status")
    public AuthStatusResponse status(HttpServletRequest request) {
        WebAuthService.WebPrincipal principal =
                (WebAuthService.WebPrincipal) request.getAttribute(WebAuthInterceptor.ATTR_PRINCIPAL);
        boolean bootstrap = webAuthService.isBootstrapRequired();
        boolean maintenance = maintenanceModeService.isMaintenance();
        if (principal == null) {
            return new AuthStatusResponse(false, null, null, false, bootstrap, maintenance, List.of());
        }
        List<String> platforms = accountLinkService.getLinkedPlatforms(principal.userId()).stream()
                .map(Platform::name).toList();
        return new AuthStatusResponse(
                true,
                principal.userId(),
                principal.name(),
                principal.admin(),
                bootstrap,
                maintenance,
                platforms
        );
    }

    @PostMapping("/auth/login/code")
    public WebAuthService.AuthSessionResult loginWithCode(@RequestBody CodeLoginRequest req) {
        return webAuthService.loginWithCode(req != null ? req.code() : null);
    }

    @PostMapping("/auth/setup/admin")
    public WebAuthService.AuthSessionResult setupAdmin(@RequestBody PasswordRequest req) {
        return webAuthService.claimBootstrapAdmin(req != null ? req.password() : null);
    }

    @PostMapping("/auth/login/admin")
    public WebAuthService.AuthSessionResult loginAdmin(@RequestBody PasswordRequest req) {
        return webAuthService.loginAdmin(req != null ? req.password() : null);
    }

    @PostMapping("/auth/login/student")
    public WebAuthService.AuthSessionResult loginStudent(@RequestBody(required = false) StudentLoginRequest req) {
        return webAuthService.loginAsWebStudent(req != null ? req.name() : null);
    }
}
