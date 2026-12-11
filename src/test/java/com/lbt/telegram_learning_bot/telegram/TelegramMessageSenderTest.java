package com.lbt.telegram_learning_bot.telegram;

import com.lbt.telegram_learning_bot.platform.BotButton;
import com.lbt.telegram_learning_bot.platform.BotKeyboard;
import com.pengrad.telegrambot.TelegramBot;
import com.pengrad.telegrambot.model.Message;
import com.pengrad.telegrambot.request.DeleteMessage;
import com.pengrad.telegrambot.request.EditMessageText;
import com.pengrad.telegrambot.request.SendDocument;
import com.pengrad.telegrambot.request.SendMessage;
import com.pengrad.telegrambot.response.BaseResponse;
import com.pengrad.telegrambot.response.SendResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("TelegramMessageSender")
class TelegramMessageSenderTest {

    @Mock private TelegramBot bot;

    private TelegramMessageSender sender;

    @BeforeEach
    void setUp() {
        sender = new TelegramMessageSender(bot);
    }

    @Test
    @DisplayName("editMenu повторяет запрос как plain text, если Telegram отклонил Markdown")
    void editMenuFallsBackToPlainTextOnMarkdownError() {
        BaseResponse markdownError = mock(BaseResponse.class);
        when(markdownError.isOk()).thenReturn(false);
        when(markdownError.description()).thenReturn("Bad Request: can't parse entities: Can't find end of the entity");

        BaseResponse plainOk = mock(BaseResponse.class);
        when(plainOk.isOk()).thenReturn(true);

        when(bot.execute(any(EditMessageText.class)))
                .thenReturn(markdownError)
                .thenReturn(plainOk);

        BotKeyboard kb = BotKeyboard.of(BotButton.callback("OK", "main_menu"));
        sender.editMenu(100L, 42, "Курс my_var_name [draft", kb);

        ArgumentCaptor<EditMessageText> captor = ArgumentCaptor.forClass(EditMessageText.class);
        verify(bot, times(2)).execute(captor.capture());

        List<EditMessageText> calls = captor.getAllValues();
        assertThat(calls.get(0).getParameters()).containsKey("parse_mode");
        assertThat(calls.get(1).getParameters()).doesNotContainKey("parse_mode");
        assertThat(calls.get(1).getParameters().get("text")).isEqualTo("Курс my_var_name [draft");
    }

    @Test
    @DisplayName("editMenu не повторяет запрос при ошибке 'message is not modified'")
    void editMenuIgnoresMessageNotModified() {
        BaseResponse notModified = mock(BaseResponse.class);
        when(notModified.isOk()).thenReturn(false);
        when(notModified.description()).thenReturn("Bad Request: message is not modified");

        when(bot.execute(any(EditMessageText.class))).thenReturn(notModified);

        sender.editMenu(100L, 42, "Same text", BotKeyboard.backToMain());

        verify(bot, times(1)).execute(any(EditMessageText.class));
        verify(bot, never()).execute(any(SendMessage.class));
    }

    @Test
    @DisplayName("editMenu при 'there is no text in the message' удаляет сообщение и отправляет новое с Markdown-fallback")
    void editMenuDeletesNonTextMessageAndSendsWithFallback() {
        BaseResponse noText = mock(BaseResponse.class);
        when(noText.isOk()).thenReturn(false);
        when(noText.description()).thenReturn("Bad Request: there is no text in the message to edit");
        when(bot.execute(any(EditMessageText.class))).thenReturn(noText);

        BaseResponse deleteOk = mock(BaseResponse.class);
        when(bot.execute(any(DeleteMessage.class))).thenReturn(deleteOk);

        SendResponse sendMdFail = mock(SendResponse.class);
        when(sendMdFail.isOk()).thenReturn(false);
        when(sendMdFail.description()).thenReturn("Bad Request: can't parse entities");

        SendResponse sendPlainOk = mock(SendResponse.class);
        when(sendPlainOk.isOk()).thenReturn(true);

        when(bot.execute(any(SendMessage.class)))
                .thenReturn(sendMdFail)
                .thenReturn(sendPlainOk);

        sender.editMenu(100L, 42, "broken_markdown_", BotKeyboard.backToMain());

        verify(bot).execute(any(DeleteMessage.class));
        ArgumentCaptor<SendMessage> sendCaptor = ArgumentCaptor.forClass(SendMessage.class);
        verify(bot, times(2)).execute(sendCaptor.capture());
        assertThat(sendCaptor.getAllValues().get(0).getParameters()).containsKey("parse_mode");
        assertThat(sendCaptor.getAllValues().get(1).getParameters()).doesNotContainKey("parse_mode");
    }

    @Test
    @DisplayName("sendDocument не передаёт null caption и возвращает messageId при успехе")
    void sendDocumentSkipsNullCaptionAndReturnsMessageId() {
        SendResponse ok = mock(SendResponse.class);
        Message msg = mock(Message.class);
        when(ok.isOk()).thenReturn(true);
        when(ok.message()).thenReturn(msg);
        when(msg.messageId()).thenReturn(321);
        when(bot.execute(any(SendDocument.class))).thenReturn(ok);

        Integer id = sender.sendDocument(555L, new byte[]{1, 2, 3}, "course.pdf", null, BotKeyboard.backToMain());

        assertThat(id).isEqualTo(321);
        ArgumentCaptor<SendDocument> captor = ArgumentCaptor.forClass(SendDocument.class);
        verify(bot).execute(captor.capture());
        assertThat(captor.getValue().getParameters()).doesNotContainKey("caption");
    }
}
