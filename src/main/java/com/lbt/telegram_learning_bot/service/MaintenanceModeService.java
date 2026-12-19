package com.lbt.telegram_learning_bot.service;

import com.lbt.telegram_learning_bot.entity.MaintenanceState;
import com.lbt.telegram_learning_bot.repository.MaintenanceStateRepository;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Сервис для управления режимом обслуживания бота.
 * При включённом режиме обычные пользователи не могут взаимодействовать с ботом,
 * а администраторы получают доступ к операциям восстановления и резервного копирования.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class MaintenanceModeService {

    private final MaintenanceStateRepository maintenanceStateRepository;

    private MaintenanceState state;

    @Autowired(required = false)
    private AdminNotificationService adminNotificationService;

    public void setAdminNotificationService(AdminNotificationService adminNotificationService) {
        this.adminNotificationService = adminNotificationService;
    }

    @PostConstruct
    public void init() {
        List<MaintenanceState> all = maintenanceStateRepository.findAll();
        if (all.isEmpty()) {
            state = new MaintenanceState();
        } else {
            state = all.get(0);
        }
        state.setMaintenanceEnabled(true);
        maintenanceStateRepository.save(state);
        log.info("Maintenance mode ENABLED by default on backend startup (safety measure). Admin must disable it manually.");
    }

    /**
     * Проверяет, включён ли режим обслуживания.
     */
    public boolean isMaintenance() {
        return state != null && state.isMaintenanceEnabled();
    }

    /**
     * Включает режим обслуживания.
     */
    @Transactional
    public void enableMaintenance() {
        if (state == null) {
            state = new MaintenanceState();
        }
        if (!state.isMaintenanceEnabled()) {
            state.setMaintenanceEnabled(true);
            maintenanceStateRepository.save(state);
            log.info("Maintenance mode ENABLED");
            if (adminNotificationService != null) {
                adminNotificationService.notifyMaintenanceChanged(true);
            }
        }
    }

    /**
     * Выключает режим обслуживания.
     */
    @Transactional
    public void disableMaintenance() {
        if (state != null && state.isMaintenanceEnabled()) {
            state.setMaintenanceEnabled(false);
            maintenanceStateRepository.save(state);
            log.info("Maintenance mode DISABLED");
            if (adminNotificationService != null) {
                adminNotificationService.notifyMaintenanceChanged(false);
            }
        }
    }

    /**
     * Переключает режим обслуживания (включить/выключить).
     */
    @Transactional
    public void toggleMaintenance() {
        if (isMaintenance()) {
            disableMaintenance();
        } else {
            enableMaintenance();
        }
    }
}