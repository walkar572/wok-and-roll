package com.wokandroll.back.booking.service;

import com.wokandroll.back.booking.dto.BookingRequest;
import com.wokandroll.back.booking.repository.BookingRepository;
import com.wokandroll.back.cafe.repository.CafeRepository;
import com.wokandroll.back.cafe.repository.CafeRepository.CafeRow;
import com.wokandroll.back.common.error.ApiException;
import com.wokandroll.back.common.time.CountryClock;
import java.math.BigDecimal;
import java.time.DateTimeException;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * Checks a booking request (#174, api-contract.md §3.10). All problems are collected and returned
 * together in one 400; the code is the code of the first problem, and the field keys are the names
 * of the request fields, as in the order validation.
 *
 * <p>The contact rules are the rules of §3.9 (the same texts as {@code OrderValidator}).
 */
@Component
public class BookingValidator {

  static final String VALIDATION_ERROR = "VALIDATION_ERROR";
  static final String UNKNOWN_CAFE = "UNKNOWN_CAFE";
  static final String PAST_DATE = "PAST_DATE";

  /** A booking can be made from today to this many days ahead. */
  static final int MAX_DAYS_AHEAD = BookingRules.MAX_DAYS_AHEAD;

  /** Booking times are on this step from the opening time. */
  static final int STEP_MINUTES = BookingRules.STEP_MINUTES;

  /** A booking for today must start at least this many minutes from now. */
  static final int MIN_LEAD_MINUTES = BookingRules.MIN_LEAD_MINUTES;

  static final int MIN_GUESTS = BookingRules.MIN_GUESTS;
  static final int MAX_GUESTS = BookingRules.MAX_GUESTS;
  static final String TOO_MANY_GUESTS =
      "For more than " + BookingRules.MAX_GUESTS + " guests, please call the café";

  private static final Pattern DATE = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");
  private static final Pattern TIME = Pattern.compile("\\d{2}:\\d{2}");
  private static final Pattern PHONE = Pattern.compile("\\+\\d{8,15}");
  // Simple on purpose: one @, no spaces, a dot in the domain (the same rule as orders).
  private static final Pattern EMAIL = Pattern.compile("[^\\s@]+@[^\\s@.]+(\\.[^\\s@.]+)+");

  private final CafeRepository cafes;
  private final CountryClock clock;

  public BookingValidator(CafeRepository cafes, CountryClock clock) {
    this.cafes = cafes;
    this.clock = clock;
  }

  /** Returns the cleaned booking, or throws 400 with all the problems. */
  public ValidBooking validate(BookingRequest request) {
    Problems problems = new Problems();

    CafeRow cafe = checkCafe(request.cafeId(), problems);
    LocalDate today = cafe == null ? null : clock.today(cafe.countryCode());
    LocalDate date = checkDate(request.date(), today, problems);
    LocalTime time = checkTimeFormat(request.time(), problems);
    if (time != null && cafe != null && date != null) {
      checkTime(time, date, today, cafe, problems);
    }
    Integer guests = checkGuests(request.guests(), problems);

    String name = checkText("contactName", request.contactName(), 2, 100, true, problems);
    String phone = checkPhone(request.contactPhone(), problems);
    String email = checkEmail(request.contactEmail(), problems);
    String comment = checkText("comment", request.comment(), 0, 300, false, problems);
    problems.throwIfAny();

    return new ValidBooking(cafe, date, time, guests, name, phone, email, comment);
  }

  // ---- café, date, time, guests -------------------------------------------------------------

  private CafeRow checkCafe(Long cafeId, Problems problems) {
    if (cafeId == null) {
      problems.add(VALIDATION_ERROR, "cafeId", "is required");
      return null;
    }
    Optional<CafeRow> cafe = cafes.findActive(cafeId);
    if (cafe.isEmpty()) {
      problems.add(UNKNOWN_CAFE, "cafeId", "Café " + cafeId + " does not exist or is closed");
    }
    return cafe.orElse(null);
  }

  private LocalDate checkDate(String raw, LocalDate today, Problems problems) {
    if (raw == null || raw.isBlank()) {
      problems.add(VALIDATION_ERROR, "date", "is required");
      return null;
    }
    LocalDate date;
    try {
      if (!DATE.matcher(raw.trim()).matches()) {
        throw new DateTimeException("format");
      }
      date = LocalDate.parse(raw.trim());
    } catch (DateTimeException e) {
      problems.add(VALIDATION_ERROR, "date", "must be a date in the format YYYY-MM-DD");
      return null;
    }
    if (today == null) {
      return date; // the café is wrong: the date cannot be compared, the café is reported
    }
    if (date.isBefore(today)) {
      problems.add(PAST_DATE, "date", "must be today or later");
      return null;
    }
    if (date.isAfter(today.plusDays(MAX_DAYS_AHEAD))) {
      problems.add(
          VALIDATION_ERROR, "date", "must be within " + MAX_DAYS_AHEAD + " days from today");
      return null;
    }
    return date;
  }

  private LocalTime checkTimeFormat(String raw, Problems problems) {
    if (raw == null || raw.isBlank()) {
      problems.add(VALIDATION_ERROR, "time", "is required");
      return null;
    }
    try {
      if (!TIME.matcher(raw.trim()).matches()) {
        throw new DateTimeException("format");
      }
      return LocalTime.parse(raw.trim());
    } catch (DateTimeException e) {
      problems.add(VALIDATION_ERROR, "time", "must be a time in the format HH:mm");
      return null;
    }
  }

  /**
   * A booking starts at opens_at and then every 30 minutes; the last start is 90 minutes before
   * closes_at, so the booking ends when the café closes. For today it must start at least 60
   * minutes from now (café time = country time).
   */
  private void checkTime(
      LocalTime time, LocalDate date, LocalDate today, CafeRow cafe, Problems problems) {
    long fromOpening = Duration.between(cafe.opensAt(), time).toMinutes();
    long untilClosing = Duration.between(time, cafe.closesAt()).toMinutes();
    boolean onGrid =
        fromOpening >= 0
            && fromOpening % STEP_MINUTES == 0
            && untilClosing >= BookingRepository.LENGTH_MINUTES;
    if (!onGrid) {
      problems.add(VALIDATION_ERROR, "time", "is not a booking time of this café");
      return;
    }
    LocalDateTime earliest = clock.now(cafe.countryCode()).plusMinutes(MIN_LEAD_MINUTES);
    if (date.equals(today) && LocalDateTime.of(date, time).isBefore(earliest)) {
      problems.add(PAST_DATE, "time", "must be at least " + MIN_LEAD_MINUTES + " minutes from now");
    }
  }

  private Integer checkGuests(BigDecimal guests, Problems problems) {
    if (guests == null) {
      problems.add(VALIDATION_ERROR, "guests", "is required");
      return null;
    }
    if (guests.stripTrailingZeros().scale() > 0) {
      problems.add(VALIDATION_ERROR, "guests", "must be a whole number");
      return null;
    }
    if (guests.compareTo(BigDecimal.valueOf(MIN_GUESTS)) < 0) {
      problems.add(VALIDATION_ERROR, "guests", "must be 1 or more");
      return null;
    }
    if (guests.compareTo(BigDecimal.valueOf(MAX_GUESTS)) > 0) {
      problems.add(VALIDATION_ERROR, "guests", TOO_MANY_GUESTS);
      return null;
    }
    return guests.intValueExact();
  }

  // ---- contact (§3.9) -----------------------------------------------------------------------

  /** Returns the trimmed text (null if empty and optional), or null after adding a problem. */
  private String checkText(
      String field, String raw, int min, int max, boolean required, Problems problems) {
    String text = raw == null ? "" : raw.trim();
    if (text.isEmpty()) {
      if (required) {
        problems.add(VALIDATION_ERROR, field, "is required");
      }
      return null;
    }
    if (text.length() < min || text.length() > max) {
      problems.add(
          VALIDATION_ERROR,
          field,
          min > 0
              ? "must be " + min + " to " + max + " characters"
              : "must be " + max + " characters or fewer");
      return null;
    }
    return text;
  }

  private String checkPhone(String raw, Problems problems) {
    String phone = raw == null ? "" : raw.trim();
    if (phone.isEmpty()) {
      problems.add(VALIDATION_ERROR, "contactPhone", "is required");
      return null;
    }
    if (!PHONE.matcher(phone).matches()) {
      problems.add(
          VALIDATION_ERROR,
          "contactPhone",
          "must be in the international format: + and 8 to 15 digits");
      return null;
    }
    return phone;
  }

  private String checkEmail(String raw, Problems problems) {
    String email = raw == null ? "" : raw.trim();
    if (email.isEmpty()) {
      return null;
    }
    if (email.length() > 254 || !EMAIL.matcher(email).matches()) {
      problems.add(
          VALIDATION_ERROR, "contactEmail", "must be a valid email of 254 characters or fewer");
      return null;
    }
    return email.toLowerCase(Locale.ROOT);
  }

  /** Collects all problems. The first one decides the error code. */
  private static final class Problems {

    private final Map<String, String> fields = new LinkedHashMap<>();
    private String code;

    void add(String problemCode, String field, String message) {
      if (code == null) {
        code = problemCode;
      }
      fields.putIfAbsent(field, message);
    }

    void throwIfAny() {
      if (code != null) {
        throw new ApiException(HttpStatus.BAD_REQUEST, code, "Invalid booking", fields);
      }
    }
  }
}
