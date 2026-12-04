package com.wokandroll.back.booking.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.wokandroll.back.booking.dto.BookingRequest;
import com.wokandroll.back.cafe.repository.CafeRepository;
import com.wokandroll.back.cafe.repository.CafeRepository.CafeRow;
import com.wokandroll.back.common.error.ApiException;
import com.wokandroll.back.common.time.CountryClock;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** The rules of api-contract.md §3.10 (#174), with a fixed "now": 25 Nov 2026, 17:40 in UZB. */
class BookingValidatorTest {

  private static final LocalDate TODAY = LocalDate.of(2026, 11, 25);
  private static final String IN_3_DAYS = "2026-11-28";

  private final CafeRepository cafes = mock(CafeRepository.class);
  private final CountryClock clock = mock(CountryClock.class);
  private final BookingValidator validator = new BookingValidator(cafes, clock);

  private final CafeRow chilanzar =
      new CafeRow(
          1,
          "UZB",
          "Wok & Roll Chilanzar",
          "Tashkent",
          "12 Bunyodkor Ave, Tashkent",
          "+998712000001",
          LocalTime.of(10, 0),
          LocalTime.of(22, 0),
          5,
          "Asia/Tashkent",
          null,
          null);

  @BeforeEach
  void fixedClockAndCafe() {
    when(cafes.findActive(1)).thenReturn(Optional.of(chilanzar));
    when(clock.today("UZB")).thenReturn(TODAY);
    when(clock.now("UZB")).thenReturn(LocalDateTime.of(TODAY, LocalTime.of(17, 40)));
  }

  private static BookingRequest request(String date, String time, String guests) {
    return new BookingRequest(
        1L,
        date,
        time,
        guests == null ? null : new BigDecimal(guests),
        "  Aziz Karimov ",
        "+998901234567",
        "Aziz@Mail.UZ",
        "Window seat if possible");
  }

  private static ApiException problem(Runnable call) {
    try {
      call.run();
    } catch (ApiException e) {
      return e;
    }
    throw new AssertionError("expected a 400");
  }

  @Test
  void aGoodRequestIsCleaned() {
    ValidBooking booking = validator.validate(request(IN_3_DAYS, "19:30", "4"));

    assertThat(booking.cafe()).isEqualTo(chilanzar);
    assertThat(booking.date()).isEqualTo(LocalDate.of(2026, 11, 28));
    assertThat(booking.time()).isEqualTo(LocalTime.of(19, 30));
    assertThat(booking.guests()).isEqualTo(4);
    assertThat(booking.contactName()).isEqualTo("Aziz Karimov");
    assertThat(booking.contactEmail()).isEqualTo("aziz@mail.uz");
  }

  @Test
  void theDateIsFromTodayTo30DaysAhead() {
    validator.validate(request("2026-11-25", "20:00", "2"));
    validator.validate(request("2026-12-25", "20:00", "2"));

    ApiException past = problem(() -> validator.validate(request("2026-11-24", "20:00", "2")));
    assertThat(past.getCode()).isEqualTo("PAST_DATE");
    assertThat(past.getFields()).containsOnlyKeys("date");

    ApiException far = problem(() -> validator.validate(request("2026-12-26", "20:00", "2")));
    assertThat(far.getCode()).isEqualTo("VALIDATION_ERROR");
    assertThat(far.getFields()).containsOnlyKeys("date");
  }

  @ParameterizedTest
  @ValueSource(strings = {"21.11.2026", "2026-13-40", "2026-11-5", " "})
  void aWrongDateFormatIsValidationErrorOnDate(String date) {
    ApiException e = problem(() -> validator.validate(request(date, "19:30", "2")));

    assertThat(e.getCode()).isEqualTo("VALIDATION_ERROR");
    assertThat(e.getFields()).containsOnlyKeys("date");
  }

  @ParameterizedTest
  @ValueSource(strings = {"10:00", "10:30", "19:30", "20:30"})
  void aTimeOnTheStepUntil90MinutesBeforeClosingIsAccepted(String time) {
    assertThat(validator.validate(request(IN_3_DAYS, time, "2")).time())
        .isEqualTo(LocalTime.parse(time));
  }

  @ParameterizedTest
  @ValueSource(strings = {"09:30", "19:15", "19:31", "21:00", "21:30", "7:30 pm", "19:30:00"})
  void anyOtherTimeIsValidationErrorOnTime(String time) {
    ApiException e = problem(() -> validator.validate(request(IN_3_DAYS, time, "2")));

    assertThat(e.getCode()).isEqualTo("VALIDATION_ERROR");
    assertThat(e.getFields()).containsOnlyKeys("time");
  }

  @Test
  void todayTheTimeMustBeAtLeast60MinutesFromNow() {
    // now is 17:40, so 18:40 is the earliest start: 18:30 is too soon, 19:00 is fine
    ApiException e = problem(() -> validator.validate(request("2026-11-25", "18:30", "2")));
    assertThat(e.getCode()).isEqualTo("PAST_DATE");
    assertThat(e.getFields()).containsOnlyKeys("time");

    assertThat(validator.validate(request("2026-11-25", "19:00", "2")).time())
        .isEqualTo(LocalTime.of(19, 0));
  }

  @Test
  void guestsAreAWholeNumberFrom1To8() {
    assertThat(validator.validate(request(IN_3_DAYS, "19:30", "1")).guests()).isEqualTo(1);
    assertThat(validator.validate(request(IN_3_DAYS, "19:30", "8")).guests()).isEqualTo(8);
    assertThat(validator.validate(request(IN_3_DAYS, "19:30", "4.0")).guests()).isEqualTo(4);

    for (String wrong : new String[] {"0", "-1", "2.5", null}) {
      ApiException e = problem(() -> validator.validate(request(IN_3_DAYS, "19:30", wrong)));
      assertThat(e.getCode()).isEqualTo("VALIDATION_ERROR");
      assertThat(e.getFields()).containsOnlyKeys("guests");
    }
    ApiException nine = problem(() -> validator.validate(request(IN_3_DAYS, "19:30", "9")));
    assertThat(nine.getFields()).containsEntry("guests", BookingValidator.TOO_MANY_GUESTS);
  }

  @Test
  void anUnknownOrClosedCafeIsUnknownCafe() {
    when(cafes.findActive(99)).thenReturn(Optional.empty());
    BookingRequest unknown =
        new BookingRequest(
            99L, IN_3_DAYS, "19:30", BigDecimal.TWO, "Aziz", "+998901234567", null, null);

    ApiException e = problem(() -> validator.validate(unknown));

    assertThat(e.getCode()).isEqualTo("UNKNOWN_CAFE");
    assertThat(e.getFields()).containsOnlyKeys("cafeId");
  }

  @Test
  void allProblemsComeTogetherAndTheFirstGivesTheCode() {
    BookingRequest bad =
        new BookingRequest(1L, "2026-11-24", "7pm", new BigDecimal("9"), "A", "123", "x", null);

    assertThatThrownBy(() -> validator.validate(bad))
        .isInstanceOfSatisfying(
            ApiException.class,
            e -> {
              assertThat(e.getCode()).isEqualTo("PAST_DATE");
              assertThat(e.getFields())
                  .containsOnlyKeys(
                      "date", "time", "guests", "contactName", "contactPhone", "contactEmail");
            });
  }
}
