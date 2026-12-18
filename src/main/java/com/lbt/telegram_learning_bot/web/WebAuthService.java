package com.lbt.telegram_learning_bot.web;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.lbt.telegram_learning_bot.entity.AdminUser;
import com.lbt.telegram_learning_bot.entity.LinkCode;
import com.lbt.telegram_learning_bot.entity.LinkedAccount;
import com.lbt.telegram_learning_bot.entity.User;
import com.lbt.telegram_learning_bot.entity.WebAdminCredential;
import com.lbt.telegram_learning_bot.platform.Platform;
import com.lbt.telegram_learning_bot.repository.AdminUserRepository;
import com.lbt.telegram_learning_bot.repository.LinkCodeRepository;
import com.lbt.telegram_learning_bot.repository.LinkedAccountRepository;
import com.lbt.telegram_learning_bot.repository.UserRepository;
import com.lbt.telegram_learning_bot.repository.WebAdminCredentialRepository;
import com.lbt.telegram_learning_bot.service.AccountLinkService;
import com.lbt.telegram_learning_bot.service.AdminNotificationService;
import com.lbt.telegram_learning_bot.service.UserSettingsService;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import javax.crypto.Mac;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

@Slf4j
@Service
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
    private final UserRepository userRepository;

    @Value("${web.auth.secret:}")
    private String configuredSecret;

    @Value("${web.admin.password:}")
    private String configuredAdminPassword;

    @Value("${admin.user-id:}")
    private Long configuredAdminUserId;

    @Value("${admin.vk-user-id:}")
    private Long configuredAdminVkId;

    private LinkedAccountRepository linkedAccountRepository;
    private AdminNotificationService adminNotificationService;

    @Value("${testing.mode:false}")
    private boolean testingMode;

    @Value("${testing.password:}")
    private String testingPassword;

    @Value("${admin.email:rosenberg1893@gmail.com}")
    private String adminEmail;

    @Value("${admin.google.email:}")
    private String adminGoogleEmail;

    @Value("${google.client.id:}")
    private String googleClientId;

    @Value("${telegram.bot.username:}")
    private String telegramBotUsername;

    @Value("${telegram.bot.token:}")
    private String telegramBotToken;

    @Value("${brevo.api.key:}")
    private String brevoApiKey;

    @Value("${brevo.sender.email:}")
    private String brevoSenderEmail;

    @Value("${resend.api.key:}")
    private String resendApiKey;

    private byte[] signingKey;

    @Autowired
    public WebAuthService(
            LinkCodeRepository linkCodeRepository,
            AdminUserRepository adminUserRepository,
            WebAdminCredentialRepository credentialRepository,
            AccountLinkService accountLinkService,
            UserSettingsService userSettingsService,
            ObjectMapper objectMapper,
            UserRepository userRepository
    ) {
        this.linkCodeRepository = linkCodeRepository;
        this.adminUserRepository = adminUserRepository;
        this.credentialRepository = credentialRepository;
        this.accountLinkService = accountLinkService;
        this.userSettingsService = userSettingsService;
        this.objectMapper = objectMapper;
        this.userRepository = userRepository;
    }

    @Autowired(required = false)
    public void setLinkedAccountRepository(LinkedAccountRepository linkedAccountRepository) {
        this.linkedAccountRepository = linkedAccountRepository;
    }

    @Autowired(required = false)
    public void setAdminNotificationService(AdminNotificationService adminNotificationService) {
        this.adminNotificationService = adminNotificationService;
    }

    public boolean isTestingMode() {
        return testingMode;
    }

    public boolean isTestingPasswordRequired() {
        return testingPassword != null && !testingPassword.isBlank();
    }

    public String getGoogleClientId() {
        return googleClientId;
    }

    public String getTelegramBotUsername() {
        return telegramBotUsername;
    }

    public String getAdminEmail() {
        return adminEmail;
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

    public boolean isAdminEmail(String email) {
        if (email == null || email.isBlank()) return false;
        String e = email.trim().toLowerCase();
        return (adminEmail != null && !adminEmail.isBlank() && adminEmail.trim().equalsIgnoreCase(e))
                || (adminGoogleEmail != null && !adminGoogleEmail.isBlank() && adminGoogleEmail.trim().equalsIgnoreCase(e));
    }

    @Transactional
    public void requestEmailCode(String rawEmail) {
        if (rawEmail == null || rawEmail.isBlank() || !rawEmail.contains("@")) {
            throw new IllegalArgumentException("Введите корректный адрес электронной почты");
        }
        String email = rawEmail.trim().toLowerCase();
        String code = String.format("%06d", RANDOM.nextInt(999999));

        if (userRepository != null) {
            User user = userRepository.findByEmailIgnoreCase(email).orElseGet(() -> {
                User newUser = new User();
                newUser.setEmail(email);
                newUser.setRole("STUDENT");
                return newUser;
            });

            if (isAdminEmail(email)) {
                user.setRole("ADMIN");
            }

            user.setAuthCode(code);
            user.setAuthCodeExpiresAt(Instant.now().plusSeconds(15 * 60)); // 15 mins
            userRepository.save(user);
        }

        // Print debug code to console as in reference
        System.out.println("============== КОД ДЛЯ ВХОДА " + email + " : " + code + " ==============");
        log.info("============== КОД ДЛЯ ВХОДА {} : {} ==============", email, code);

        sendEmailCodeSafely(email, code);
    }

    private void sendEmailCodeSafely(String email, String code) {
        try {
            if (brevoApiKey != null && !brevoApiKey.isBlank()) {
                HttpClient client = HttpClient.newBuilder()
                        .connectTimeout(Duration.ofSeconds(10))
                        .build();
                String senderEmail = (brevoSenderEmail != null && !brevoSenderEmail.isBlank())
                        ? brevoSenderEmail
                        : (adminEmail != null && !adminEmail.isBlank() ? adminEmail : "noreply@lbt.org");

                String jsonPayload = String.format(
                        "{" +
                        "\"sender\":{\"name\":\"LBT Learning\",\"email\":\"%s\"}," +
                        "\"to\":[{\"email\":\"%s\"}]," +
                        "\"subject\":\"Код авторизации LBT\"," +
                        "\"htmlContent\":\"<div style='font-family:sans-serif;padding:20px;color:#111;'>" +
                        "<h2>Вход в платформу обучения</h2>" +
                        "<p>Ваш код для входа: <strong style='font-size:24px;letter-spacing:4px;color:#0ea5e9;'>%s</strong></p>" +
                        "<p>Код действует 15 минут.</p>" +
                        "</div>\"" +
                        "}",
                        senderEmail, email, code
                );

                HttpRequest httpRequest = HttpRequest.newBuilder()
                        .uri(URI.create("https://api.brevo.com/v3/smtp/email"))
                        .header("api-key", brevoApiKey)
                        .header("Content-Type", "application/json")
                        .header("Accept", "application/json")
                        .timeout(Duration.ofSeconds(10))
                        .POST(HttpRequest.BodyPublishers.ofString(jsonPayload))
                        .build();

                HttpResponse<String> response = client.send(httpRequest, HttpResponse.BodyHandlers.ofString());
                log.info("Brevo API Response: {} {}", response.statusCode(), response.body());
            } else if (resendApiKey != null && !resendApiKey.isBlank()) {
                HttpClient client = HttpClient.newBuilder()
                        .connectTimeout(Duration.ofSeconds(10))
                        .build();
                String jsonPayload = String.format(
                        "{\"from\":\"onboarding@resend.dev\",\"to\":\"%s\",\"subject\":\"Код авторизации LBT\",\"html\":\"<p>Ваш код для входа: <strong>%s</strong></p>\"}",
                        email, code
                );
                HttpRequest httpRequest = HttpRequest.newBuilder()
                        .uri(URI.create("https://api.resend.com/emails"))
                        .header("Authorization", "Bearer " + resendApiKey)
                        .header("Content-Type", "application/json")
                        .timeout(Duration.ofSeconds(10))
                        .POST(HttpRequest.BodyPublishers.ofString(jsonPayload))
                        .build();
                HttpResponse<String> response = client.send(httpRequest, HttpResponse.BodyHandlers.ofString());
                log.info("Resend API Response: {} {}", response.statusCode(), response.body());
            }
        } catch (Exception e) {
            log.warn("Не удалось отправить email через Brevo/Resend API: {}", e.getMessage());
        }
    }

    @Transactional
    public AuthSessionResult verifyEmailCode(String rawEmail, String rawCode) {
        if (rawEmail == null || rawEmail.isBlank() || rawCode == null || rawCode.isBlank()) {
            throw new IllegalArgumentException("Введите email и 6-значный код подтверждения");
        }
        String email = rawEmail.trim().toLowerCase();
        String code = rawCode.trim();

        User user = null;
        if (userRepository != null) {
            user = userRepository.findByEmailIgnoreCase(email)
                    .orElseThrow(() -> new IllegalArgumentException("Пользователь с таким email не найден. Запросите код заново."));

            if (user.getAuthCode() == null || !user.getAuthCode().equals(code)) {
                throw new IllegalArgumentException("Неверный код или срок его действия истёк.");
            }
            if (user.getAuthCodeExpiresAt() != null && user.getAuthCodeExpiresAt().isBefore(Instant.now())) {
                throw new IllegalArgumentException("Срок действия кода истёк. Запросите новый код.");
            }

            user.setAuthCode(null);
            user.setAuthCodeExpiresAt(null);
        }

        boolean isAdmin = isAdminEmail(email) || (user != null && "ADMIN".equalsIgnoreCase(user.getRole()));

        Long internalUserId;
        if (user != null && user.getInternalUserId() != null) {
            internalUserId = user.getInternalUserId();
        } else if (isAdmin) {
            internalUserId = ensureAdminUserRecord();
        } else {
            long hash = Math.abs((long) email.hashCode());
            internalUserId = -(2_500_000_000L + (hash % 6_500_000_000L) + 1L);
        }

        if (user != null) {
            if (isAdmin) {
                user.setRole("ADMIN");
            }
            user.setInternalUserId(internalUserId);
            userRepository.save(user);
        }

        userSettingsService.getSettings(internalUserId);
        List<String> platforms = accountLinkService.getLinkedPlatforms(internalUserId).stream()
                .map(Platform::name).toList();

        String displayName = email.split("@")[0];
        String token = issueToken(internalUserId, displayName + " (Email)", isAdmin);
        return new AuthSessionResult(token, internalUserId, displayName, isAdmin, platforms);
    }

    @Transactional
    public AuthSessionResult testLogin(String role, String password) {
        if (!testingMode) {
            throw new SecurityException("Тестовый режим отключён (TESTING_MODE=false)");
        }
        if (isTestingPasswordRequired()) {
            if (password == null || password.isBlank()) {
                throw new SecurityException("Введите пароль тестового режима");
            }
            byte[] provided = sha256(password.trim().getBytes(StandardCharsets.UTF_8));
            byte[] expected = sha256(testingPassword.trim().getBytes(StandardCharsets.UTF_8));
            if (!MessageDigest.isEqual(provided, expected)) {
                throw new SecurityException("Неверный пароль тестового режима");
            }
        }

        if ("ADMIN".equalsIgnoreCase(role)) {
            return loginAsTestAdmin();
        } else {
            return loginAsTestStudent();
        }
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
        boolean isAdmin = isConfiguredBotOrDbAdmin(userId);
        if (isAdmin && !adminUserRepository.existsByUserId(userId)) {
            AdminUser admin = new AdminUser();
            admin.setUserId(userId);
            adminUserRepository.save(admin);
        }
        userSettingsService.getSettings(userId);
        List<String> platforms = accountLinkService.getLinkedPlatforms(userId).stream()
                .map(Platform::name).toList();
        Platform issuerPlatform = linkCode.getIssuerPlatform() != null ? linkCode.getIssuerPlatform() : Platform.TELEGRAM;
        if (adminNotificationService != null) {
            adminNotificationService.recordAuthLogin(issuerPlatform);
        }
        String platformName = issuerPlatform.name();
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
        String sub = null;

        if (credential != null && !credential.isBlank()) {
            String[] parts = credential.split("\\.");
            if (parts.length >= 2) {
                try {
                    byte[] payloadBytes = Base64.getUrlDecoder().decode(parts[1]);
                    JsonNode jwt = objectMapper.readTree(payloadBytes);
                    if (jwt.has("email")) {
                        email = jwt.get("email").asText();
                    }
                    if (jwt.has("name")) {
                        name = jwt.get("name").asText();
                    }
                    if (jwt.has("sub")) {
                        sub = jwt.get("sub").asText();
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

        boolean isAdmin = isAdminEmail(email);

        Long userId;
        if (isAdmin) {
            userId = ensureAdminUserRecord();
        } else {
            long hash = Math.abs((long) email.hashCode());
            userId = -(2_000_000_000L + (hash % 7_000_000_000L) + 1L);
        }

        if (userRepository != null) {
            final String gEmail = email;
            final Long gUserId = userId;
            final String gSub = sub;
            final boolean gAdmin = isAdmin;
            User user = userRepository.findByEmailIgnoreCase(gEmail).orElseGet(() -> {
                User u = new User();
                u.setEmail(gEmail);
                u.setRole(gAdmin ? "ADMIN" : "STUDENT");
                u.setInternalUserId(gUserId);
                return u;
            });
            if (gSub != null) {
                user.setGoogleId(gSub);
            }
            if (gAdmin) {
                user.setRole("ADMIN");
            }
            userRepository.save(user);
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

        // Cryptographic HMAC-SHA256 signature verification if bot token is configured
        if (telegramBotToken != null && !telegramBotToken.isBlank() && hash != null && !hash.isBlank()) {
            boolean valid = verifyTelegramWidgetHash(telegramId, firstName, username, authDate, hash);
            if (!valid) {
                throw new SecurityException("Подпись виджета Telegram недействительна");
            }
        }

        Long internalId = accountLinkService.resolveInternalUserId(Platform.TELEGRAM, telegramId);
        boolean isAdmin = isConfiguredBotOrDbAdmin(internalId)
                || (configuredAdminUserId != null && configuredAdminUserId.equals(telegramId));
        if (isAdmin && !adminUserRepository.existsByUserId(internalId)) {
            AdminUser admin = new AdminUser();
            admin.setUserId(internalId);
            adminUserRepository.save(admin);
        }
        String displayName = firstName != null && !firstName.isBlank()
                ? firstName
                : (username != null && !username.isBlank() ? "@" + username : "Пользователь");

        if (userRepository != null) {
            User user = userRepository.findByTelegramId(telegramId).orElseGet(() -> {
                User u = new User();
                u.setTelegramId(telegramId);
                u.setRole(isAdmin ? "ADMIN" : "STUDENT");
                u.setInternalUserId(internalId);
                return u;
            });
            if (isAdmin) {
                user.setRole("ADMIN");
            }
            userRepository.save(user);
        }

        userSettingsService.getSettings(internalId);
        List<String> platforms = accountLinkService.getLinkedPlatforms(internalId).stream()
                .map(Platform::name).toList();
        if (adminNotificationService != null) {
            adminNotificationService.recordAuthLogin(Platform.TELEGRAM);
        }
        String token = issueToken(internalId, displayName + " (TG)", isAdmin);
        return new AuthSessionResult(token, internalId, displayName, isAdmin, platforms);
    }

    private boolean isConfiguredBotOrDbAdmin(Long internalUserId) {
        if (internalUserId == null) return false;
        if (adminUserRepository.existsByUserId(internalUserId)) return true;
        if (configuredAdminUserId != null && configuredAdminUserId != 0 && configuredAdminUserId.equals(internalUserId)) {
            return true;
        }
        if (configuredAdminVkId != null && configuredAdminVkId > 0 && configuredAdminVkId.equals(internalUserId)) {
            return true;
        }
        if (linkedAccountRepository != null) {
            List<LinkedAccount> accounts = linkedAccountRepository.findByInternalUserId(internalUserId);
            for (LinkedAccount acc : accounts) {
                if (acc.getExternalUserId() == null) continue;
                if (acc.getPlatform() == Platform.TELEGRAM
                        && configuredAdminUserId != null
                        && configuredAdminUserId.equals(acc.getExternalUserId())) {
                    return true;
                }
                if (acc.getPlatform() == Platform.VK
                        && configuredAdminVkId != null
                        && configuredAdminVkId.equals(acc.getExternalUserId())) {
                    return true;
                }
            }
        }
        return false;
    }

    private boolean verifyTelegramWidgetHash(Long telegramId, String firstName, String username, String authDate, String hash) {
        try {
            Map<String, String> data = new TreeMap<>();
            if (telegramId != null) data.put("id", String.valueOf(telegramId));
            if (firstName != null && !firstName.isBlank()) data.put("first_name", firstName);
            if (username != null && !username.isBlank()) data.put("username", username);
            if (authDate != null && !authDate.isBlank()) data.put("auth_date", authDate);

            String checkString = data.entrySet().stream()
                    .map(entry -> entry.getKey() + "=" + entry.getValue())
                    .collect(java.util.stream.Collectors.joining("\n"));

            byte[] secretKey = sha256(telegramBotToken.getBytes(StandardCharsets.UTF_8));
            Mac mac = Mac.getInstance(HMAC_ALG);
            mac.init(new SecretKeySpec(secretKey, HMAC_ALG));
            byte[] calculated = mac.doFinal(checkString.getBytes(StandardCharsets.UTF_8));

            StringBuilder hex = new StringBuilder();
            for (byte b : calculated) {
                hex.append(String.format("%02x", b));
            }
            return hex.toString().equalsIgnoreCase(hash);
        } catch (Exception e) {
            log.warn("Telegram widget hash verification error", e);
            return false;
        }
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
