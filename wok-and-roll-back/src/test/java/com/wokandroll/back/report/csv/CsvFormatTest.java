package com.wokandroll.back.report.csv;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import org.junit.jupiter.api.Test;

/** The cell rules of api-contract.md section 3.19: RFC 4180 and CSV injection (OWASP). */
class CsvFormatTest {

  @Test
  void aPlainCellIsWrittenAsItIs() {
    assertThat(CsvFormat.text("Uzbekistan")).isEqualTo("Uzbekistan");
    assertThat(CsvFormat.text("")).isEmpty();
    assertThat(CsvFormat.text(null)).isEmpty();
  }

  @Test
  void aCellWithACommaAQuoteOrALineBreakIsQuotedAndInnerQuotesAreDoubled() {
    assertThat(CsvFormat.text("Georgia, Tbilisi")).isEqualTo("\"Georgia, Tbilisi\"");
    assertThat(CsvFormat.text("say \"hi\"")).isEqualTo("\"say \"\"hi\"\"\"");
    assertThat(CsvFormat.text("two\nlines")).isEqualTo("\"two\nlines\"");
    assertThat(CsvFormat.text("two\r\nlines")).isEqualTo("\"two\r\nlines\"");
  }

  @Test
  void aTextCellThatStartsLikeAFormulaGetsALeadingApostrophe() {
    assertThat(CsvFormat.text("=SUM(A1:A2)")).isEqualTo("'=SUM(A1:A2)");
    assertThat(CsvFormat.text("+1")).isEqualTo("'+1");
    assertThat(CsvFormat.text("-1")).isEqualTo("'-1");
    assertThat(CsvFormat.text("@cmd")).isEqualTo("'@cmd");
    assertThat(CsvFormat.text("\tx")).isEqualTo("'\tx");
  }

  @Test
  void aCellThatStartsWithACarriageReturnGetsTheApostropheAndIsQuoted() {
    assertThat(CsvFormat.text("\rx")).isEqualTo("\"'\rx\"");
  }

  @Test
  void theApostropheComesBeforeTheQuotes() {
    assertThat(CsvFormat.text("=A,B")).isEqualTo("\"'=A,B\"");
  }

  @Test
  void aFormulaCharacterInTheMiddleIsNotChanged() {
    assertThat(CsvFormat.text("a=b")).isEqualTo("a=b");
    assertThat(CsvFormat.text("UZB-2026")).isEqualTo("UZB-2026");
  }

  @Test
  void moneyHasExactlyTwoDecimalsWithADotAndNoSeparatorOrExponent() {
    assertThat(CsvFormat.money(new BigDecimal("0"))).isEqualTo("0.00");
    assertThat(CsvFormat.money(new BigDecimal("52340"))).isEqualTo("52340.00");
    assertThat(CsvFormat.money(new BigDecimal("1E+3"))).isEqualTo("1000.00");
    assertThat(CsvFormat.money(new BigDecimal("170.025"))).isEqualTo("170.03");
    assertThat(CsvFormat.money(new BigDecimal("1234567.5"))).isEqualTo("1234567.50");
  }

  @Test
  void aNegativeNumberIsANumberAndGetsNoApostrophe() {
    assertThat(CsvFormat.money(new BigDecimal("-5.00"))).isEqualTo("-5.00");
  }

  @Test
  void aLineEndsWithCrLf() {
    assertThat(CsvFormat.line("a", "b", "c")).isEqualTo("a,b,c\r\n");
  }
}
