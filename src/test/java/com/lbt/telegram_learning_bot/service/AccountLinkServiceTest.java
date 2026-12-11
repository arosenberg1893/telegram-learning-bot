package com.lbt.telegram_learning_bot.service;

import com.lbt.telegram_learning_bot.entity.LinkCode;
import com.lbt.telegram_learning_bot.entity.LinkedAccount;
import com.lbt.telegram_learning_bot.entity.UserSettings;
import com.lbt.telegram_learning_bot.platform.Platform;
import com.lbt.telegram_learning_bot.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("AccountLinkService")
class AccountLinkServiceTest {

    @Mock private LinkedAccountRepository linkedAccountRepository;
    @Mock private LinkCodeRepository linkCodeRepository;
    @Mock private UserProgressRepository userProgressRepository;
    @Mock private UserMistakeRepository userMistakeRepository;
    @Mock private UserStudyTimeRepository userStudyTimeRepository;
    @Mock private UserTestResultRepository userTestResultRepository;
    @Mock private UserSessionRepository userSessionRepository;
    @Mock private UserSettingsRepository userSettingsRepository;
    @Mock private UserSessionService userSessionService;

    private UserLockService userLockService;
    private AccountLinkService service;

    @BeforeEach
    void setUp() {
        userLockService = new UserLockService();
        service = new AccountLinkService(
                linkedAccountRepository,
                linkCodeRepository,
                userProgressRepository,
                userMistakeRepository,
                userStudyTimeRepository,
                userTestResultRepository,
                userSessionRepository,
                userSettingsRepository,
                userLockService,
                userSessionService
        );
    }

    @Test
    @DisplayName("resolveInternalUserId регистрирует нового пользователя если его ещё нет")
    void registersNewUserIfAbsent() {
        when(linkedAccountRepository.findByPlatformAndExternalUserId(Platform.TELEGRAM, 111L))
                .thenReturn(Optional.empty());
        when(linkedAccountRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        Long internalId = service.resolveInternalUserId(Platform.TELEGRAM, 111L);

        assertThat(internalId).isEqualTo(111L);
        verify(linkedAccountRepository).save(argThat(acc ->
                acc.getInternalUserId().equals(111L)
                        && acc.getPlatform() == Platform.TELEGRAM
                        && acc.getExternalUserId().equals(111L)));
    }

    @Test
    @DisplayName("generateLinkCode чистит просроченные коды и сохраняет уникальный 6-символьный код")
    void generatesAndSavesLinkCode() {
        when(linkCodeRepository.findByCodeAndUsedFalse(anyString())).thenReturn(Optional.empty());
        when(linkCodeRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        String code = service.generateLinkCode(100L, Platform.TELEGRAM);

        assertThat(code).hasSize(6);
        verify(linkCodeRepository).deleteExpiredBefore(any(Instant.class));
        verify(linkCodeRepository).save(argThat(lc ->
                code.equals(lc.getCode())
                        && lc.getIssuerInternalUserId().equals(100L)
                        && lc.getIssuerPlatform() == Platform.TELEGRAM
                        && !lc.isUsed()));
    }

    @Test
    @DisplayName("applyLinkCode возвращает INVALID_CODE для несуществующего или просроченного кода")
    void returnsInvalidCodeWhenMissingOrExpired() {
        when(linkCodeRepository.findByCodeAndUsedFalse("NOPE")).thenReturn(Optional.empty());
        assertThat(service.applyLinkCode(" nope ", Platform.VK, 200L))
                .isEqualTo(AccountLinkService.LinkResult.INVALID_CODE);

        LinkCode expired = buildCode("EXP123", 100L, Platform.TELEGRAM, Instant.now().minus(1, ChronoUnit.MINUTES));
        when(linkCodeRepository.findByCodeAndUsedFalse("EXP123")).thenReturn(Optional.of(expired));

        assertThat(service.applyLinkCode("exp123", Platform.VK, 200L))
                .isEqualTo(AccountLinkService.LinkResult.INVALID_CODE);
        verify(linkCodeRepository).delete(expired);
    }

    @Test
    @DisplayName("applyLinkCode отклоняет привязку на той же платформе")
    void rejectsSamePlatform() {
        LinkCode code = buildCode("ABC123", 100L, Platform.TELEGRAM, Instant.now().plus(10, ChronoUnit.MINUTES));
        when(linkCodeRepository.findByCodeAndUsedFalse("ABC123")).thenReturn(Optional.of(code));

        assertThat(service.applyLinkCode("abc123", Platform.TELEGRAM, 200L))
                .isEqualTo(AccountLinkService.LinkResult.SAME_PLATFORM);
    }

    @Test
    @DisplayName("applyLinkCode возвращает ALREADY_LINKED и ALREADY_LINKED_ELSEWHERE")
    void checksAlreadyLinkedCases() {
        LinkCode code = buildCode("ABC123", 100L, Platform.TELEGRAM, Instant.now().plus(10, ChronoUnit.MINUTES));
        when(linkCodeRepository.findByCodeAndUsedFalse("ABC123")).thenReturn(Optional.of(code));
        when(linkedAccountRepository.findByPlatformAndExternalUserId(Platform.VK, 200L))
                .thenReturn(Optional.of(new LinkedAccount(100L, Platform.VK, 200L)));

        assertThat(service.applyLinkCode("ABC123", Platform.VK, 200L))
                .isEqualTo(AccountLinkService.LinkResult.ALREADY_LINKED);

        when(linkedAccountRepository.findByPlatformAndExternalUserId(Platform.VK, 300L))
                .thenReturn(Optional.of(new LinkedAccount(300L, Platform.VK, 300L)));
        when(linkedAccountRepository.findByInternalUserId(300L))
                .thenReturn(List.of(
                        new LinkedAccount(300L, Platform.VK, 300L),
                        new LinkedAccount(300L, Platform.TELEGRAM, 999L)
                ));

        assertThat(service.applyLinkCode("ABC123", Platform.VK, 300L))
                .isEqualTo(AccountLinkService.LinkResult.ALREADY_LINKED_ELSEWHERE);
    }

    @Test
    @DisplayName("applyLinkCode возвращает CONFLICT_NEEDS_CHOICE если прогресс есть с обеих сторон")
    void returnsConflictWhenBothHaveProgress() {
        LinkCode code = buildCode("CONF12", 100L, Platform.TELEGRAM, Instant.now().plus(10, ChronoUnit.MINUTES));
        when(linkCodeRepository.findByCodeAndUsedFalse("CONF12")).thenReturn(Optional.of(code));
        when(linkedAccountRepository.findByPlatformAndExternalUserId(Platform.VK, 200L))
                .thenReturn(Optional.of(new LinkedAccount(200L, Platform.VK, 200L)));
        when(linkedAccountRepository.findByInternalUserId(200L))
                .thenReturn(List.of(new LinkedAccount(200L, Platform.VK, 200L)));
        when(userProgressRepository.existsByUserId(100L)).thenReturn(true);
        when(userProgressRepository.existsByUserId(200L)).thenReturn(true);

        assertThat(service.applyLinkCode("CONF12", Platform.VK, 200L))
                .isEqualTo(AccountLinkService.LinkResult.CONFLICT_NEEDS_CHOICE);
    }

    @Test
    @DisplayName("applyLinkCode автоматически объединяет аккаунты и инвалидирует кэш сессий обоих")
    void autoMergesWhenOnlyOneSideHasProgressAndEvictsSessionCache() {
        LinkCode code = buildCode("AUTO12", 100L, Platform.TELEGRAM, Instant.now().plus(10, ChronoUnit.MINUTES));
        when(linkCodeRepository.findByCodeAndUsedFalse("AUTO12")).thenReturn(Optional.of(code));
        when(linkedAccountRepository.findByPlatformAndExternalUserId(Platform.VK, 200L))
                .thenReturn(Optional.of(new LinkedAccount(200L, Platform.VK, 200L)));
        LinkedAccount vkAcc = new LinkedAccount(200L, Platform.VK, 200L);
        when(linkedAccountRepository.findByInternalUserId(200L)).thenReturn(List.of(vkAcc));
        when(userProgressRepository.existsByUserId(100L)).thenReturn(true);
        when(userProgressRepository.existsByUserId(200L)).thenReturn(false);
        when(linkedAccountRepository.existsByPlatformAndExternalUserId(Platform.VK, 200L)).thenReturn(true);

        AccountLinkService.LinkResult result = service.applyLinkCode("AUTO12", Platform.VK, 200L);

        assertThat(result).isEqualTo(AccountLinkService.LinkResult.LINKED_AUTO_MERGE);
        assertThat(vkAcc.getInternalUserId()).isEqualTo(100L);
        assertThat(code.isUsed()).isTrue();
        verify(userSessionService).evictFromCache(100L);
        verify(userSessionService).evictFromCache(200L);
        verify(userProgressRepository).deleteByUserId(200L);
    }

    @Test
    @DisplayName("resolveConflictKeepTelegram симметрично сохраняет Telegram-аккаунт, даже если код выпустил Telegram и применил VK")
    void resolveConflictKeepTelegramWorksWhenVkAppliesTelegramCode() {
        // Код выпустил Telegram (issuer = 100L), применил VK (receiver = 200L)
        LinkCode code = buildCode("TGKEEP", 100L, Platform.TELEGRAM, Instant.now().plus(10, ChronoUnit.MINUTES));
        when(linkCodeRepository.findByCodeAndUsedFalse("TGKEEP")).thenReturn(Optional.of(code));
        LinkedAccount vkAcc = new LinkedAccount(200L, Platform.VK, 200L);
        when(linkedAccountRepository.findByInternalUserId(200L)).thenReturn(List.of(vkAcc));
        when(linkedAccountRepository.existsByPlatformAndExternalUserId(Platform.VK, 200L)).thenReturn(true);

        service.resolveConflictKeepTelegram(200L, "TGKEEP", Platform.VK, 200L);

        // Master должен быть Telegram (100L), slave — VK (200L)
        verify(userProgressRepository).copyUserProgress(200L, 100L);
        verify(userProgressRepository).deleteByUserId(200L);
        assertThat(vkAcc.getInternalUserId()).isEqualTo(100L);
    }

    @Test
    @DisplayName("resolveConflictKeepVk симметрично сохраняет VK-аккаунт, даже если код выпустил VK и применил Telegram")
    void resolveConflictKeepVkWorksWhenTgAppliesVkCode() {
        // Код выпустил VK (issuer = 200L), применил Telegram (receiver = 100L)
        LinkCode code = buildCode("VKKEEP", 200L, Platform.VK, Instant.now().plus(10, ChronoUnit.MINUTES));
        when(linkCodeRepository.findByCodeAndUsedFalse("VKKEEP")).thenReturn(Optional.of(code));
        LinkedAccount tgAcc = new LinkedAccount(100L, Platform.TELEGRAM, 100L);
        when(linkedAccountRepository.findByInternalUserId(100L)).thenReturn(List.of(tgAcc));
        when(linkedAccountRepository.existsByPlatformAndExternalUserId(Platform.TELEGRAM, 100L)).thenReturn(true);

        service.resolveConflictKeepVk(100L, "VKKEEP", Platform.TELEGRAM, 100L);

        // Master должен быть VK (200L), slave — Telegram (100L)
        verify(userProgressRepository).copyUserProgress(100L, 200L);
        verify(userProgressRepository).deleteByUserId(100L);
        assertThat(tgAcc.getInternalUserId()).isEqualTo(200L);
    }

    @Test
    @DisplayName("resolveConflictMerge корректно копирует настройки со slave на master без мутации @Id")
    void resolveConflictMergeCopiesSettingsWithoutMutatingEntityId() {
        LinkCode code = buildCode("MERGE1", 200L, Platform.VK, Instant.now().plus(10, ChronoUnit.MINUTES));
        when(linkCodeRepository.findByCodeAndUsedFalse("MERGE1")).thenReturn(Optional.of(code));

        UserSettings vkSettings = new UserSettings(200L, false, 15, 4, false, false);
        UserSettings tgSettings = new UserSettings(100L, true, 5, 2, true, true);
        when(userSettingsRepository.findById(200L)).thenReturn(Optional.of(vkSettings));
        when(userSettingsRepository.findById(100L)).thenReturn(Optional.of(tgSettings));
        when(linkedAccountRepository.findByInternalUserId(200L)).thenReturn(List.of());
        when(linkedAccountRepository.existsByPlatformAndExternalUserId(Platform.VK, 200L)).thenReturn(true);

        // master = 100L (TG), slave = 200L (VK), но выбираем настройки от VK (200L)
        service.resolveConflictMerge(100L, 200L, 200L, "MERGE1", Platform.VK, 200L);

        ArgumentCaptor<UserSettings> savedSettings = ArgumentCaptor.forClass(UserSettings.class);
        verify(userSettingsRepository).save(savedSettings.capture());
        assertThat(savedSettings.getValue().getUserId()).isEqualTo(100L);
        assertThat(savedSettings.getValue().getPageSize()).isEqualTo(15);
        assertThat(savedSettings.getValue().getShuffleOptions()).isFalse();
        assertThat(savedSettings.getValue().getTestQuestionsPerBlock()).isEqualTo(4);
        assertThat(savedSettings.getValue().getShowExplanations()).isFalse();
        assertThat(savedSettings.getValue().getIncludeQuestionsInPdf()).isFalse();
        verify(userSettingsRepository).deleteById(200L);
        verify(userSessionService).evictFromCache(100L);
        verify(userSessionService).evictFromCache(200L);
    }

    private LinkCode buildCode(String code, Long issuerId, Platform platform, Instant expiresAt) {
        LinkCode lc = new LinkCode();
        lc.setCode(code);
        lc.setIssuerInternalUserId(issuerId);
        lc.setIssuerPlatform(platform);
        lc.setCreatedAt(Instant.now());
        lc.setExpiresAt(expiresAt);
        lc.setUsed(false);
        return lc;
    }
}
