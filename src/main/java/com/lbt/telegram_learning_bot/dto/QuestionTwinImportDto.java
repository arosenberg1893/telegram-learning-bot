package com.lbt.telegram_learning_bot.dto;

import lombok.Data;

import java.util.List;

@Data
public class QuestionTwinImportDto {
    private String text;
    private List<String> images;
    private List<String> options;
    private int correctIndex;
    private String explanation;
}
