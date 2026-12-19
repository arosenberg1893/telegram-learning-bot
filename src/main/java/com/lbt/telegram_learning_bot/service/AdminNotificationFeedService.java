package com.lbt.telegram_learning_bot.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.lbt.telegram_learning_bot.dto.AdminNotificationDto;
import com.lbt.telegram_learning_bot.entity.AdminNotification;
import com.lbt.telegram_learning_bot.repository.AdminNotificationRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Сервис управления лентой системных уведомлений для веб-интерфейса администратора.
 * Дублирует и агрегирует все уведомления, отправляемые в Telegram и VK боты.
 */
@Slf4j
@Service
public class AdminNotificationFeedService {

    private static final int MAX_MEMORY_ITEMS = 150;
    private static final TypeReference<List<String>> STRING_LIST_TYPE = new TypeReference<>() {};

    private final AdminNotificationRepository repository;
    private final ObjectMapper objectMapper;
    private final List<AdminNotificationDto> memoryBuffer = new CopyOnWriteArrayList<>();
    private final AtomicLong fallbackIdGen = new AtomicLong(-1000L);

    public AdminNotificationFeedService(
            @Autowired(required = false) AdminNotificationRepository repository,
            ObjectMapper objectMapper
    ) {
        this.repository = repository;
        this.objectMapper = objectMapper;
    }

    /**
     * Регистрирует новое событие в ленте уведомлений администратора.
     */
    public synchronized AdminNotificationDto recordEvent(String type, String severity, String title, List<String> lines) {
        String safeType = type != null ? type.toUpperCase() : "SYSTEM_ALERT";
        String safeSeverity = severity != null ? severity.toLowerCase() : "info";
        String safeTitle = title != null && !title.isBlank() ? title.trim() : "Системное уведомление";
        List<String> safeLines = lines != null ? new ArrayList<>(lines) : Collections.emptyList();
        String message = String.join("\n", safeLines);

        String detailsJson = "[]";
        try {
            detailsJson = objectMapper.writeValueAsString(safeLines);
        } catch (Exception e) {
            log.debug("Failed to serialize details json: {}", e.getMessage());
        }

        AdminNotificationDto resultDto;

        if (repository != null) {
            try {
                AdminNotification entity = new AdminNotification(safeType, safeSeverity, safeTitle, message, detailsJson);
                entity = repository.save(entity);
                resultDto = new AdminNotificationDto(
                        entity.getId(),
                        entity.getType(),
                        entity.getSeverity(),
                        entity.getTitle(),
                        entity.getMessage(),
                        safeLines,
                        entity.isRead(),
                        entity.getCreatedAt() != null ? entity.getCreatedAt() : Instant.now()
                );
            } catch (Exception e) {
                log.warn("Failed to persist admin notification to DB, using in-memory: {}", e.getMessage());
                resultDto = createInMemoryDto(safeType, safeSeverity, safeTitle, message, safeLines);
            }
        } else {
            resultDto = createInMemoryDto(safeType, safeSeverity, safeTitle, message, safeLines);
        }

        memoryBuffer.add(0, resultDto);
        while (memoryBuffer.size() > MAX_MEMORY_ITEMS) {
            memoryBuffer.remove(memoryBuffer.size() - 1);
        }

        log.debug("Recorded admin notification [{}]: {}", safeType, safeTitle);
        return resultDto;
    }

    private AdminNotificationDto createInMemoryDto(String type, String severity, String title, String message, List<String> lines) {
        return new AdminNotificationDto(
                fallbackIdGen.decrementAndGet(),
                type,
                severity,
                title,
                message,
                lines,
                false,
                Instant.now()
        );
    }

    /**
     * Возвращает список уведомлений (от новых к старым).
     */
    public List<AdminNotificationDto> getNotifications() {
        if (repository != null) {
            try {
                List<AdminNotification> entities = repository.findAllByOrderByCreatedAtDesc();
                List<AdminNotificationDto> dtos = new ArrayList<>();
                for (AdminNotification entity : entities) {
                    List<String> lines = parseLines(entity.getDetailsJson(), entity.getMessage());
                    dtos.add(new AdminNotificationDto(
                            entity.getId(),
                            entity.getType(),
                            entity.getSeverity(),
                            entity.getTitle(),
                            entity.getMessage(),
                            lines,
                            entity.isRead(),
                            entity.getCreatedAt()
                    ));
                }
                return dtos;
            } catch (Exception e) {
                log.warn("Failed to read admin notifications from DB, falling back to memory: {}", e.getMessage());
            }
        }
        return new ArrayList<>(memoryBuffer);
    }

    /**
     * Возвращает количество непрочитанных уведомлений.
     */
    public long getUnreadCount() {
        if (repository != null) {
            try {
                return repository.countByReadFalse();
            } catch (Exception e) {
                log.debug("DB countByReadFalse failed: {}", e.getMessage());
            }
        }
        return memoryBuffer.stream().filter(n -> !n.read()).count();
    }

    /**
     * Помечает уведомление как прочитанное.
     */
    @Transactional
    public void markAsRead(Long id) {
        if (id == null) return;

        if (repository != null && id > 0) {
            try {
                repository.findById(id).ifPresent(entity -> {
                    entity.setRead(true);
                    repository.save(entity);
                });
            } catch (Exception e) {
                log.warn("Failed to mark notification {} as read in DB: {}", id, e.getMessage());
            }
        }

        for (int i = 0; i < memoryBuffer.size(); i++) {
            AdminNotificationDto item = memoryBuffer.get(i);
            if (Objects.equals(item.id(), id)) {
                memoryBuffer.set(i, new AdminNotificationDto(
                        item.id(), item.type(), item.severity(), item.title(), item.message(), item.lines(), true, item.createdAt()
                ));
                break;
            }
        }
    }

    /**
     * Помечает все уведомления как прочитанные.
     */
    @Transactional
    public void markAllAsRead() {
        if (repository != null) {
            try {
                repository.markAllAsRead();
            } catch (Exception e) {
                log.warn("Failed to mark all as read in DB: {}", e.getMessage());
            }
        }

        for (int i = 0; i < memoryBuffer.size(); i++) {
            AdminNotificationDto item = memoryBuffer.get(i);
            if (!item.read()) {
                memoryBuffer.set(i, new AdminNotificationDto(
                        item.id(), item.type(), item.severity(), item.title(), item.message(), item.lines(), true, item.createdAt()
                ));
            }
        }
    }

    /**
     * Удаляет конкретное уведомление по ID.
     */
    @Transactional
    public void deleteNotification(Long id) {
        if (id == null) return;

        if (repository != null && id > 0) {
            try {
                repository.deleteById(id);
            } catch (Exception e) {
                log.warn("Failed to delete notification {} in DB: {}", id, e.getMessage());
            }
        }

        memoryBuffer.removeIf(item -> Objects.equals(item.id(), id));
    }

    /**
     * Очищает всю ленту уведомлений.
     */
    @Transactional
    public void clearAll() {
        if (repository != null) {
            try {
                repository.deleteAll();
            } catch (Exception e) {
                log.warn("Failed to clear notifications in DB: {}", e.getMessage());
            }
        }
        memoryBuffer.clear();
    }

    private List<String> parseLines(String json, String fallbackMessage) {
        if (json != null && !json.isBlank()) {
            try {
                return objectMapper.readValue(json, STRING_LIST_TYPE);
            } catch (Exception ignored) {}
        }
        if (fallbackMessage != null && !fallbackMessage.isBlank()) {
            return Arrays.asList(fallbackMessage.split("\n"));
        }
        return Collections.emptyList();
    }
}
