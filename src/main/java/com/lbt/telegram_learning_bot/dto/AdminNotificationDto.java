package com.lbt.telegram_learning_bot.dto;

import java.time.Instant;
import java.util.List;

public record AdminNotificationDto(
        Long id,
        String type,
        String severity,
        String title,
        String message,
        List<String> lines,
        boolean read,
        Instant createdAt
) {}
