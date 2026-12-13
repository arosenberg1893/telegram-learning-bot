package com.lbt.telegram_learning_bot.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;

@Entity
@Table(name = "users")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "email", unique = true, length = 190)
    private String email;

    @Column(name = "role", nullable = false, length = 32)
    private String role = "STUDENT";

    @Column(name = "auth_code", length = 32)
    private String authCode;

    @Column(name = "auth_code_expires_at")
    private Instant authCodeExpiresAt;

    @Column(name = "internal_user_id")
    private Long internalUserId;

    @Column(name = "telegram_id")
    private Long telegramId;

    @Column(name = "google_id", length = 190)
    private String googleId;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private Instant createdAt;
}
