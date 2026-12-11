package com.lbt.telegram_learning_bot.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lbt.telegram_learning_bot.entity.AdminUser;
import com.lbt.telegram_learning_bot.entity.LinkCode;
import com.lbt.telegram_learning_bot.entity.WebAdminCredential;
import com.lbt.telegram_learning_bot.platform.Platform;
import com.lbt.telegram_learning_bot.repository.AdminUserRepository;
import com.lbt.telegram_learning_bot.repository.LinkCodeRepository;
import com.lbt.telegram_learning_bot.repository.WebAdminCredentialRepository;
import com.lbt.telegram_learning_bot.service.AccountLinkService;
import com.lbt.telegram_learning_bot.service.UserSettingsService;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import javax.crypto.Mac;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Optional;

@Slf4j
@Service
@RequiredArgsConstructor
public class WebAuthService {

    private static final String HMAC_ALG = "HmacSHA256";
    private static final int PBKDF2_ITERATIONS = 120_000;
    private static final int PBKDF2_KEY_BITS = 256;
    private static final long TOKEN_TTL_SECONDS = 24 * 60 * 60L;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final LinkCodeRepository linkCodeRepository;
    private final AdminUserRepository adminUserRepository;
    private final WebAdminCredentialRepository credentialRepository;
    private final AccountLinkService accountLinkService;
    private final UserSettingsService userSettingsService;
    private final ObjectMapper objectMapper;

    @Value("${web.auth.secret:}")
    private String configuredSecret;

    @Value("${web.admin.password:}")
    private String configuredAdminPassword;

    @Value("${admin.user-id:}")
    private Long configuredAdminUserId;

    @Value("${testing.mode:false}")
    private boolean testingMode;

    @Value("${admin.google.email:}")
    private String adminGoogleEmail;

    @Value("${google.client.id:}")
    private String googleClientId;

    @Value("${telegram.bot.username:}")
    private String telegramBotUsername;

    @Value("${telegram.bot.token:}")
    private String telegramBotToken;

    private byte[] signingKey;

    public boolean isTestingMode() {
        return testingMode;
    }

    public String getGoogleClientId() {
        return googleClientId;
    }

    public String getTelegramBotUsername() {
        return telegramBotUsername;
    }

    @PostConstruct
    void initKey() {
        if (configuredSecret != null && !configuredSecret.isBlank()) {
            signingKey = sha256(configuredSecret.getBytes(StandardCharsets.UTF_8));
        } else {
            signingKey = new byte[32];
            RANDOM.nextBytes(signingKey);
            log.info("Initialized ephemeral HMAC key for web session tokens");
        }
    }

    public record WebPrincipal(Long userId, String name, boolean admin, long exp) {}

    public boolean isBootstrapRequired() {
        return (configuredAdminPassword == null || configuredAdminPassword.isBlank())
                && credentialRepository.count() == 0;
    }

    @Transactional
    public AuthSessionResult loginWithCode(String rawCode) {
        if (rawCode == null || rawCode.isBlank()) {
            throw new IllegalArgumentException("Введите код из бота");
        }
        String normalized = rawCode.trim().toUpperCase();
        Optional<LinkCode> codeOpt = linkCodeRepository.findByCodeAndUsedFalse(normalized);
        if (codeOpt.isEmpty()) {
            throw new IllegalArgumentException("Код не найден или уже использован");
        }
        LinkCode linkCode = codeOpt.get();
        if (linkCode.isExpired()) {
            linkCodeRepository.delete(linkCode);
            throw new IllegalArgumentException("Срок действия кода истёк. Запросите новый в боте (/web)");
        }
        linkCode.setUsed(true);
        linkCodeRepository.save(linkCode);

        Long userId = linkCode.getIssuerInternalUserId();
        boolean isAdmin = adminUserRepository.existsByUserId(userId)
                || (configuredAdminUserId != null && configuredAdminUserId.equals(userId));
        userSettingsService.getSettings(userId);
        List<String> platforms = accountLinkService.getLinkedPlatforms(userId).stream()
                .map(Platform::name).toList();
        String platformName = linkCode.getIssuerPlatform() != null ? linkCode.getIssuerPlatform().name() : "TG";
        String name = (isAdmin ? "Администратор (" : "Ученик (") + platformName + " #" + Math.abs(userId) + ")";
        String token = issueToken(userId, name, isAdmin);
        return new AuthSessionResult(token, userId, name, isAdmin, platforms);
    }

    @Transactional
    public AuthSessionResult loginAsTestAdmin() {
        if (!testingMode) {
            throw new SecurityException("Тестовый режим отключён (TESTING_MODE=false)");
        }
        Long adminId = ensureAdminUserRecord();
        String name = "Администратор (Test Mode)";
        String token = issueToken(adminId, name, true);
        List<String> platforms = accountLinkService.getLinkedPlatforms(adminId).stream()
                .map(Platform::name).toList();
        return new AuthSessionResult(token, adminId, name, true, platforms);
    }

    @Transactional
    public AuthSessionResult loginAsTestStudent() {
        if (!testingMode) {
            throw new SecurityException("Тестовый режим отключён (TESTING_MODE=false)");
        }
        return loginAsWebStudent("Тестовый ученик (dev)");
    }

    @Transactional
    public AuthSessionResult loginWithGoogle(String credential, String directEmail, String directName) {
        String email = directEmail;
        String name = directName;

        if (credential != null && !credential.isBlank()) {
            String[] parts = credential.split("\\.");
            if (parts.length >= 2) {
                try {
                    byte[] payloadBytes = Base64.getUrlDecoder().decode(parts[1]);
                    com.fasterxml.jackson.databind.JsonNode jwt = objectMapper.readTree(payloadBytes);
                    if (jwt.has("email")) {
                        email = jwt.get("email").asText();
                    }
                    if (jwt.has("name")) {
                        name = jwt.get("name").asText();
                    }
                } catch (Exception e) {
                    log.warn("Failed to parse Google ID token payload", e);
                }
            }
        }

        if (email == null || email.isBlank()) {
            throw new IllegalArgumentException("Не удалось определить Google Email");
        }
        email = email.trim().toLowerCase();
        if (name == null || name.isBlank()) {
            name = email.split("@")[0];
        }

        boolean isAdmin = (adminGoogleEmail != null && !adminGoogleEmail.isBlank() && adminGoogleEmail.trim().equalsIgnoreCase(email));

        Long userId;
        if (isAdmin) {
            userId = ensureAdminUserRecord();
        } else {
            long hash = Math.abs((long) email.hashCode());
            userId = -(2_000_000_000L + (hash % 7_000_000_000L) + 1L);
        }

        userSettingsService.getSettings(userId);
        List<String> platforms = accountLinkService.getLinkedPlatforms(userId).stream()
                .map(Platform::name).toList();
        String token = issueToken(userId, name + " (Google)", isAdmin);
        return new AuthSessionResult(token, userId, name, isAdmin, platforms);
    }

    @Transactional
    public AuthSessionResult loginWithTelegramWidget(Long telegramId, String firstName, String username, String authDate, String hash) {
        if (telegramId == null || telegramId == 0) {
            throw new IllegalArgumentException("Некорректный Telegram ID");
        }

        Long internalId = accountLinkService.resolveInternalUserId(Platform.TELEGRAM, telegramId);
        boolean isAdmin = adminUserRepository.existsByUserId(internalId)
                || (configuredAdminUserId != null && configuredAdminUserId.equals(telegramId));
        String displayName = firstName != null && !firstName.isBlank()
                ? firstName
                : (username != null && !username.isBlank() ? "@" + username : "Пользователь");
        userSettingsService.getSettings(internalId);
        List<String> platforms = accountLinkService.getLinkedPlatforms(internalId).stream()
                .map(Platform::name).toList();
        String token = issueToken(internalId, displayName + " (TG)", isAdmin);
        return new AuthSessionResult(token, internalId, displayName, isAdmin, platforms);
    }

    @Transactional
    public AuthSessionResult claimBootstrapAdmin(String password) {
        if (!isBootstrapRequired()) {
            throw new IllegalStateException("Пароль веб-администратора уже настроен");
        }
        validateNewPassword(password);
        byte[] salt = new byte[16];
        RANDOM.nextBytes(salt);
        byte[] hash = pbkdf2(password.toCharArray(), salt);

        WebAdminCredential cred = new WebAdminCredential();
        cred.setId(1L);
        cred.setPasswordSalt(Base64.getEncoder().encodeToString(salt));
        cred.setPasswordHash(Base64.getEncoder().encodeToString(hash));
        credentialRepository.save(cred);

        Long adminId = ensureAdminUserRecord();
        String name = "Администратор";
        String token = issueToken(adminId, name, true);
        List<String> platforms = accountLinkService.getLinkedPlatforms(adminId).stream()
                .map(Platform::name).toList();
        return new AuthSessionResult(token, adminId, name, true, platforms);
    }

    @Transactional
    public AuthSessionResult loginAdmin(String password) {
        if (password == null || password.isEmpty()) {
            throw new IllegalArgumentException("Введите пароль администратора");
        }
        boolean valid = false;
        if (configuredAdminPassword != null && !configuredAdminPassword.isBlank()) {
            byte[] provided = sha256(password.getBytes(StandardCharsets.UTF_8));
            byte[] expected = sha256(configuredAdminPassword.getBytes(StandardCharsets.UTF_8));
            valid = MessageDigest.isEqual(provided, expected);
        } else {
            Optional<WebAdminCredential> credOpt = credentialRepository.findById(1L);
            if (credOpt.isEmpty()) {
                throw new IllegalStateException("Сначала задайте пароль веб-администратора");
            }
            WebAdminCredential cred = credOpt.get();
            byte[] salt = Base64.getDecoder().decode(cred.getPasswordSalt());
            byte[] expectedHash = Base64.getDecoder().decode(cred.getPasswordHash());
            byte[] actualHash = pbkdf2(password.toCharArray(), salt);
            valid = MessageDigest.isEqual(actualHash, expectedHash);
        }

        if (!valid) {
            throw new SecurityException("Неверный пароль администратора");
        }

        Long adminId = ensureAdminUserRecord();
        String name = "Администратор";
        String token = issueToken(adminId, name, true);
        List<String> platforms = accountLinkService.getLinkedPlatforms(adminId).stream()
                .map(Platform::name).toList();
        return new AuthSessionResult(token, adminId, name, true, platforms);
    }

    @Transactional
    public AuthSessionResult loginAsWebStudent(String displayName) {
        long suffix = RANDOM.nextInt(1000);
        long webUserId = -((System.currentTimeMillis() % 1_000_000_000L) * 1000L + suffix + 1L);
        String cleanName = (displayName != null && !displayName.isBlank())
                ? displayName.trim().substring(0, Math.min(displayName.trim().length(), 48))
                : "Веб-ученик";
        userSettingsService.getSettings(webUserId);
        String token = issueToken(webUserId, cleanName, false);
        return new AuthSessionResult(token, webUserId, cleanName, false, List.of());
    }

    public Optional<WebPrincipal> verifyBearerHeader(String authHeader) {
        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            return Optional.empty();
        }
        String token = authHeader.substring(7).trim();
        return verifyToken(token);
    }

    public Optional<WebPrincipal> verifyToken(String token) {
        if (token == null || token.isBlank()) return Optional.empty();
        String[] parts = token.split("\\.");
        if (parts.length != 2) return Optional.empty();
        try {
            byte[] payloadBytes = Base64.getUrlDecoder().decode(parts[0]);
            byte[] sigBytes = Base64.getUrlDecoder().decode(parts[1]);
            byte[] expectedSig = hmac(payloadBytes);
            if (!MessageDigest.isEqual(sigBytes, expectedSig)) {
                return Optional.empty();
            }
            WebPrincipal parsed = objectMapper.readValue(payloadBytes, WebPrincipal.class);
            if (parsed.userId() == null || parsed.exp() < Instant.now().getEpochSecond()) {
                return Optional.empty();
            }
            boolean currentAdmin = parsed.admin() && adminUserRepository.existsByUserId(parsed.userId());
            return Optional.of(new WebPrincipal(parsed.userId(), parsed.name(), currentAdmin, parsed.exp()));
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    public String issueToken(Long userId, String name, boolean admin) {
        try {
            long exp = Instant.now().getEpochSecond() + TOKEN_TTL_SECONDS;
            WebPrincipal payload = new WebPrincipal(userId, name, admin, exp);
            byte[] payloadBytes = objectMapper.writeValueAsBytes(payload);
            byte[] sigBytes = hmac(payloadBytes);
            return Base64.getUrlEncoder().withoutPadding().encodeToString(payloadBytes)
                    + "."
                    + Base64.getUrlEncoder().withoutPadding().encodeToString(sigBytes);
        } catch (Exception e) {
            throw new IllegalStateException("Failed to sign token", e);
        }
    }

    private Long ensureAdminUserRecord() {
        Long targetId = (configuredAdminUserId != null && configuredAdminUserId != 0)
                ? configuredAdminUserId
                : adminUserRepository.findAll().stream().findFirst().map(AdminUser::getUserId).orElse(1L);
        if (!adminUserRepository.existsByUserId(targetId)) {
            AdminUser admin = new AdminUser();
            admin.setUserId(targetId);
            adminUserRepository.save(admin);
        }
        userSettingsService.getSettings(targetId);
        return targetId;
    }

    private void validateNewPassword(String password) {
        if (password == null || password.length() < 6) {
            throw new IllegalArgumentException("Пароль администратора должен содержать минимум 6 символов");
        }
    }

    private byte[] hmac(byte[] data) throws Exception {
        Mac mac = Mac.getInstance(HMAC_ALG);
        mac.init(new SecretKeySpec(signingKey, HMAC_ALG));
        return mac.doFinal(data);
    }

    private static byte[] pbkdf2(char[] password, byte[] salt) {
        try {
            PBEKeySpec spec = new PBEKeySpec(password, salt, PBKDF2_ITERATIONS, PBKDF2_KEY_BITS);
            SecretKeyFactory skf = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
            return skf.generateSecret(spec).getEncoded();
        } catch (Exception e) {
            throw new IllegalStateException("PBKDF2 error", e);
        }
    }

    private static byte[] sha256(byte[] input) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(input);
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 error", e);
        }
    }

    public record AuthSessionResult(
            String token,
            Long userId,
            String name,
            boolean admin,
            List<String> platforms
    ) {}
}
