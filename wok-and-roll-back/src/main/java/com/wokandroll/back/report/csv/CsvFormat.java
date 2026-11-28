package com.wokandroll.back.report.csv;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * The CSV rules of api-contract.md section 3.19: RFC 4180 (comma, CRLF, quotes doubled) and the
 * OWASP rule against CSV injection (a text cell that a spreadsheet could read as a formula gets a
 * leading apostrophe). Numbers are never changed: money has 2 decimals with a dot, no separators.
 */
final class CsvFormat {

  static final String LINE_END = "\r\n";

  /** A text cell that starts with one of these is a formula for Excel and Google Sheets. */
  private static final String FORMULA_STARTS = "=+-@\t\r";

  private CsvFormat() {}

  /** A text cell: the injection prefix first, then quotes if the cell needs them. */
  static String text(String value) {
    String cell = value == null ? "" : value;
    if (!cell.isEmpty() && FORMULA_STARTS.indexOf(cell.charAt(0)) >= 0) {
      cell = "'" + cell;
    }
    boolean needsQuotes =
        cell.indexOf(',') >= 0
            || cell.indexOf('"') >= 0
            || cell.indexOf('\r') >= 0
            || cell.indexOf('\n') >= 0;
    return needsQuotes ? "\"" + cell.replace("\"", "\"\"") + "\"" : cell;
  }

  /** Money: exactly 2 decimals, a dot, no exponent, no thousands separator. */
  static String money(BigDecimal value) {
    return value.setScale(2, RoundingMode.HALF_UP).toPlainString();
  }

  static String whole(long value) {
    return Long.toString(value);
  }

  /** One line: the cells are already formatted, they are joined with commas and end with CRLF. */
  static String line(String... cells) {
    return String.join(",", cells) + LINE_END;
  }
}
