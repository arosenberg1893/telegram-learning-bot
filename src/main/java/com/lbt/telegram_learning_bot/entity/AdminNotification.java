package com.lbt.telegram_learning_bot.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;

@Entity
@Table(name = "admin_notifications")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class AdminNotification {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "type", nullable = false, length = 64)
    private String type; // STARTUP, SHUTDOWN, BACKUP, LOG_ARCHIVE, BUG_REPORT, HOURLY_DIGEST, MAINTENANCE, SYSTEM_ALERT

    @Column(name = "severity", nullable = false, length = 32)
    private String severity; // info, success, warning, error

    @Column(name = "title", nullable = false, length = 500)
    private String title;

    @Column(name = "message", columnDefinition = "TEXT")
    private String message;

    @Column(name = "details_json", columnDefinition = "TEXT")
    private String detailsJson;

    @Column(name = "is_read", nullable = false)
    private boolean read = false;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public AdminNotification(String type, String severity, String title, String message, String detailsJson) {
        this.type = type;
        this.severity = severity;
        this.title = title;
        this.message = message;
        this.detailsJson = detailsJson;
        this.read = false;
        this.createdAt = Instant.now();
    }
}
