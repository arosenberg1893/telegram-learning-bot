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
        boolean testingMode = webAuthService.isTestingMode();
        boolean testingPasswordRequired = webAuthService.isTestingPasswordRequired();
        boolean maintenance = maintenanceModeService.isMaintenance();
        String googleClientId = webAuthService.getGoogleClientId();
        String botUsername = webAuthService.getTelegramBotUsername();
        if (principal == null) {
            return new AuthStatusResponse(false, null, null, false, bootstrap, testingMode, testingPasswordRequired, maintenance, List.of(), googleClientId, botUsername);
        }
        List<String> platforms = accountLinkService.getLinkedPlatforms(principal.userId()).stream()
                .map(Platform::name).toList();
        return new AuthStatusResponse(
                true,
                principal.userId(),
                principal.name(),
                principal.admin(),
                bootstrap,
                testingMode,
                testingPasswordRequired,
                maintenance,
                platforms,
                googleClientId,
                botUsername
        );
    }

    @PostMapping("/auth/request-code")
    public Map<String, Object> requestEmailCode(@RequestBody RequestEmailCodeRequest req) {
        if (req == null || req.email() == null || req.email().isBlank()) {
            throw new IllegalArgumentException("Введите email");
        }
        webAuthService.requestEmailCode(req.email());
        return Map.of("success", true, "email", req.email().trim().toLowerCase());
    }

    @PostMapping("/auth/verify-code")
    public WebAuthService.AuthSessionResult verifyEmailCode(@RequestBody VerifyEmailCodeRequest req) {
        if (req == null || req.email() == null || req.code() == null) {
            throw new IllegalArgumentException("Введите email и код подтверждения");
        }
        return webAuthService.verifyEmailCode(req.email(), req.code());
    }

    @PostMapping("/auth/test")
    public WebAuthService.AuthSessionResult loginTestCustom(@RequestBody TestLoginRequest req) {
        String role = req != null && req.role() != null ? req.role() : "STUDENT";
        String password = req != null ? req.password() : null;
        return webAuthService.testLogin(role, password);
    }

    @PostMapping("/auth/test/admin")
    public WebAuthService.AuthSessionResult loginTestAdmin() {
        return webAuthService.loginAsTestAdmin();
    }

    @PostMapping("/auth/test/student")
    public WebAuthService.AuthSessionResult loginTestStudent() {
        return webAuthService.loginAsTestStudent();
    }

    @PostMapping("/auth/login/google")
    public WebAuthService.AuthSessionResult loginGoogle(@RequestBody GoogleLoginRequest req) {
        return webAuthService.loginWithGoogle(
                req != null ? req.credential() : null,
                req != null ? req.email() : null,
                req != null ? req.name() : null
        );
    }

    @PostMapping("/auth/login/telegram")
    public WebAuthService.AuthSessionResult loginTelegram(@RequestBody TelegramLoginRequest req) {
        if (req == null || req.id() == null) {
            throw new IllegalArgumentException("Данные Telegram отсутствуют");
        }
        return webAuthService.loginWithTelegramWidget(req.id(), req.first_name(), req.username(), req.auth_date(), req.hash());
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
