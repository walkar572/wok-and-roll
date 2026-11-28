package com.wokandroll.back.payment;

import com.wokandroll.back.common.error.ApiException;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;

/**
 * The card of a demo payment (api-contract.md section 3.22): the number (spaces and dashes
 * allowed), the expiry MM/YY and the CVC are checked like a real provider would, but only the test
 * cards of the contract are accepted, so nobody types a real card into a demo. Nothing of the card
 * leaves this class except its brand and its last 4 digits.
 */
final class CardCheck {

  /** The test cards that are paid. */
  static final Set<String> APPROVED = Set.of("4242424242424242", "5555555555554444");

  /** The test card that the bank declines (402 PAYMENT_DECLINED). */
  static final String DECLINED = "4000000000000002";

  private static final Pattern EXPIRY = Pattern.compile("^(\\d{2})\\s*/\\s*(\\d{2})$");
  private static final Pattern CVC = Pattern.compile("^\\d{3}$");

  /** A card that passed the checks: what may be kept of it, and whether the bank declines it. */
  record Card(String brand, String last4, boolean declined) {}

  private CardCheck() {}

  /** Every problem at once, field by field (400 VALIDATION_ERROR); otherwise the card. */
  static Card check(String number, String expiry, String cvc, LocalDate today) {
    Map<String, String> problems = new LinkedHashMap<>();
    String digits = number == null ? "" : number.replaceAll("[\\s-]", "");
    if (!digits.matches("\\d{12,19}") || !luhn(digits)) {
      problems.put("cardNumber", "Enter a valid card number");
    } else if (!APPROVED.contains(digits) && !DECLINED.equals(digits)) {
      problems.put(
          "cardNumber", "This is a demo payment: use a test card, for example 4242 4242 4242 4242");
    }
    YearMonth month = expiry(expiry);
    if (month == null) {
      problems.put("expiry", "Enter the expiry as MM/YY");
    } else if (month.isBefore(YearMonth.from(today))) {
      problems.put("expiry", "The card has expired");
    } else if (month.isAfter(YearMonth.from(today).plusYears(20))) {
      problems.put("expiry", "Enter the expiry as MM/YY");
    }
    if (cvc == null || !CVC.matcher(cvc.strip()).matches()) {
      problems.put("cvc", "Enter the 3 digits on the back of the card");
    }
    if (!problems.isEmpty()) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST,
          "VALIDATION_ERROR",
          problems.values().iterator().next(),
          problems);
    }
    return new Card(brand(digits), digits.substring(digits.length() - 4), DECLINED.equals(digits));
  }

  /** The Luhn checksum every card number has. */
  static boolean luhn(String digits) {
    int sum = 0;
    boolean twice = false;
    for (int i = digits.length() - 1; i >= 0; i--) {
      int digit = digits.charAt(i) - '0';
      if (twice) {
        digit *= 2;
        if (digit > 9) {
          digit -= 9;
        }
      }
      sum += digit;
      twice = !twice;
    }
    return sum % 10 == 0;
  }

  /** The brand by the first digits. */
  static String brand(String digits) {
    if (digits.startsWith("4")) {
      return "VISA";
    }
    int two = Integer.parseInt(digits.substring(0, 2));
    int four = Integer.parseInt(digits.substring(0, 4));
    if ((two >= 51 && two <= 55) || (four >= 2221 && four <= 2720)) {
      return "MASTERCARD";
    }
    return "CARD";
  }

  private static YearMonth expiry(String value) {
    if (value == null) {
      return null;
    }
    Matcher m = EXPIRY.matcher(value.strip());
    if (!m.matches()) {
      return null;
    }
    int month = Integer.parseInt(m.group(1));
    if (month < 1 || month > 12) {
      return null;
    }
    return YearMonth.of(2000 + Integer.parseInt(m.group(2)), month);
  }
}
