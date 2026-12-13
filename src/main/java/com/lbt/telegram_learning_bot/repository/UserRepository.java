package com.lbt.telegram_learning_bot.repository;

import com.lbt.telegram_learning_bot.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface UserRepository extends JpaRepository<User, Long> {
    Optional<User> findByEmailIgnoreCase(String email);
    Optional<User> findByEmail(String email);
    Optional<User> findByTelegramId(Long telegramId);
    Optional<User> findByInternalUserId(Long internalUserId);
}
