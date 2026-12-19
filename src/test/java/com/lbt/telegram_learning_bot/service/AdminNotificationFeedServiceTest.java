package com.lbt.telegram_learning_bot.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lbt.telegram_learning_bot.dto.AdminNotificationDto;
import com.lbt.telegram_learning_bot.entity.AdminNotification;
import com.lbt.telegram_learning_bot.repository.AdminNotificationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("AdminNotificationFeedService")
class AdminNotificationFeedServiceTest {

    @Mock
    private AdminNotificationRepository repository;

    private ObjectMapper objectMapper;
    private AdminNotificationFeedService feedService;

    @BeforeEach
    void setUp() {
        objectMapper = new ObjectMapper();
        feedService = new AdminNotificationFeedService(repository, objectMapper);
    }

    @Test
    @DisplayName("records event in DB and memory buffer")
    void recordsEventSuccessfully() {
        when(repository.save(any(AdminNotification.class))).thenAnswer(invocation -> {
            AdminNotification n = invocation.getArgument(0);
            n.setId(42L);
            n.setCreatedAt(Instant.now());
            return n;
        });

        AdminNotificationDto dto = feedService.recordEvent(
                "STARTUP",
                "success",
                "🟢 Сервер запущен",
                List.of("• Telegram: активен", "• VK: активен")
        );

        assertThat(dto).isNotNull();
        assertThat(dto.id()).isEqualTo(42L);
        assertThat(dto.type()).isEqualTo("STARTUP");
        assertThat(dto.severity()).isEqualTo("success");
        assertThat(dto.lines()).containsExactly("• Telegram: активен", "• VK: активен");
        assertThat(dto.read()).isFalse();

        ArgumentCaptor<AdminNotification> captor = ArgumentCaptor.forClass(AdminNotification.class);
        verify(repository).save(captor.capture());
        assertThat(captor.getValue().getTitle()).isEqualTo("🟢 Сервер запущен");
    }

    @Test
    @DisplayName("marks notification read and marks all read")
    void marksReadAndAllRead() {
        AdminNotification entity = new AdminNotification("BACKUP", "success", "Бэкап готов", "msg", "[]");
        entity.setId(10L);
        entity.setRead(false);

        when(repository.findById(10L)).thenReturn(Optional.of(entity));

        feedService.markAsRead(10L);

        verify(repository).save(argThat(AdminNotification::isRead));

        feedService.markAllAsRead();
        verify(repository).markAllAsRead();
    }

    @Test
    @DisplayName("deletes single notification and clears all")
    void deletesAndClears() {
        feedService.deleteNotification(55L);
        verify(repository).deleteById(55L);

        feedService.clearAll();
        verify(repository).deleteAll();
    }

    @Test
    @DisplayName("falls back gracefully to memory buffer when repository is null")
    void inMemoryFallbackWithoutRepo() {
        AdminNotificationFeedService memOnly = new AdminNotificationFeedService(null, objectMapper);

        AdminNotificationDto dto = memOnly.recordEvent("SHUTDOWN", "warning", "🔴 Остановка", List.of("Причина: Ctrl+C"));
        assertThat(dto.id()).isLessThan(0);
        assertThat(memOnly.getNotifications()).hasSize(1);
        assertThat(memOnly.getUnreadCount()).isEqualTo(1);

        memOnly.markAsRead(dto.id());
        assertThat(memOnly.getUnreadCount()).isEqualTo(0);

        memOnly.clearAll();
        assertThat(memOnly.getNotifications()).isEmpty();
    }
}
