package com.lbt.telegram_learning_bot.config;

import com.lbt.telegram_learning_bot.entity.AdminUser;
import com.lbt.telegram_learning_bot.platform.Platform;
import com.lbt.telegram_learning_bot.repository.AdminUserRepository;
import com.lbt.telegram_learning_bot.service.AccountLinkService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;

@Slf4j
@Component
public class AdminInitializer implements CommandLineRunner {

    private final AdminUserRepository adminUserRepository;
    private AccountLinkService accountLinkService;

    @Value("${admin.user-id:}")
    private Long adminTelegramId;

    @Value("${admin.vk-user-id:}")
    private Long adminVkId;

    public AdminInitializer(AdminUserRepository adminUserRepository) {
        this.adminUserRepository = adminUserRepository;
    }

    @Autowired(required = false)
    public void setAccountLinkService(AccountLinkService accountLinkService) {
        this.accountLinkService = accountLinkService;
    }

    @Override
    public void run(String... args) {
        boolean anyConfigured = false;
        if (adminTelegramId != null && adminTelegramId != 0) {
            anyConfigured = true;
            Long tgInternalId = accountLinkService != null
                    ? accountLinkService.resolveInternalUserId(Platform.TELEGRAM, adminTelegramId)
                    : adminTelegramId;
            ensureAdmin(tgInternalId, "Telegram ID " + adminTelegramId);
        }
        if (adminVkId != null && adminVkId > 0) {
            anyConfigured = true;
            Long vkInternalId = accountLinkService != null
                    ? accountLinkService.resolveInternalUserId(Platform.VK, adminVkId)
                    : adminVkId;
            ensureAdmin(vkInternalId, "VK ID " + adminVkId);
        }
        if (!anyConfigured) {
            log.warn("Neither ADMIN_TELEGRAM_ID nor ADMIN_VK_ID is set. No default bot admin user will be created.");
        }
    }

    private void ensureAdmin(Long internalUserId, String sourceLabel) {
        if (internalUserId == null) return;
        if (!adminUserRepository.existsByUserId(internalUserId)) {
            AdminUser admin = new AdminUser();
            admin.setUserId(internalUserId);
            adminUserRepository.save(admin);
            log.info("Admin user ({} -> internalId={}) has been created.", sourceLabel, internalUserId);
        } else {
            log.info("Admin user ({} -> internalId={}) already exists.", sourceLabel, internalUserId);
        }
    }
}
