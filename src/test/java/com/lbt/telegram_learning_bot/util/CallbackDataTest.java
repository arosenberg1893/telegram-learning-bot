package com.lbt.telegram_learning_bot.util;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

@DisplayName("CallbackData")
class CallbackDataTest {

    @Test
    @DisplayName("парсит одиночный action без параметров")
    void parsesSingleAction() {
        CallbackData cb = CallbackData.parse("main_menu");

        assertThat(cb.action()).isEqualTo("main_menu");
        assertThat(cb.size()).isEqualTo(1);
        assertThat(cb.getString(0)).contains("main_menu");
        assertThat(cb.getString(1)).isEmpty();
        assertThat(cb.getLong(1)).isEmpty();
    }

    @Test
    @DisplayName("парсит action с Long параметром")
    void parsesActionWithLongParam() {
        CallbackData cb = CallbackData.parse("select_course:42");

        assertThat(cb.action()).isEqualTo("select_course");
        assertThat(cb.size()).isEqualTo(2);
        assertThat(cb.getLong(1)).contains(42L);
        assertThat(cb.getInt(1)).contains(42);
        assertThat(cb.getString(2)).isEmpty();
    }

    @Test
    @DisplayName("парсит action с двумя параметрами и сохраняет остаток при более чем двух двоеточиях")
    void parsesActionWithTwoParamsAndTrailingColons() {
        CallbackData cb = CallbackData.parse("courses_page:search:3");
        assertThat(cb.action()).isEqualTo("courses_page");
        assertThat(cb.getString(1)).contains("search");
        assertThat(cb.getInt(2)).contains(3);

        CallbackData withExtra = CallbackData.parse("export_course:10:2:my_courses");
        assertThat(withExtra.action()).isEqualTo("export_course");
        assertThat(withExtra.getLong(1)).contains(10L);
        assertThat(withExtra.getString(2)).contains("2:my_courses");
    }

    @Test
    @DisplayName("безопасно обрабатывает null, пустую строку и нечисловые значения")
    void handlesNullBlankAndNonNumericSafely() {
        CallbackData nullCb = CallbackData.parse(null);
        assertThat(nullCb.action()).isEmpty();
        assertThat(nullCb.size()).isEqualTo(1);

        CallbackData blankCb = CallbackData.parse("   ");
        assertThat(blankCb.action()).isEmpty();

        CallbackData badNum = CallbackData.parse("select_course:abc:xyz");
        assertThat(badNum.getLong(1)).isEmpty();
        assertThat(badNum.getInt(2)).isEmpty();
        assertThat(badNum.getString(-1)).isEmpty();
        assertThat(badNum.getString(99)).isEmpty();
    }
}
