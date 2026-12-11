package com.lbt.telegram_learning_bot.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.Instant;

/**
 * Хранит PBKDF2-хэш пароля веб-администратора (первичная настройка при пустом WEB_ADMIN_PASSWORD).
 */
@Entity
@Table(name = "web_admin_credential")
@Getter
@Setter
@NoArgsConstructor
public class WebAdminCredential {

    @Id
    private Long id = 1L;

    @Column(name = "password_hash", nullable = false, length = 255)
    private String passwordHash;

    @Column(name = "password_salt", nullable = false, length = 128)
    private String passwordSalt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private Instant updatedAt;
}
