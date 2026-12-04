package com.wokandroll.back.booking.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.wokandroll.back.booking.dto.BookingRequest;
import com.wokandroll.back.booking.dto.BookingResponse;
import com.wokandroll.back.booking.repository.BookingRepository;
import com.wokandroll.back.booking.repository.BookingRepository.NewBooking;
import com.wokandroll.back.booking.repository.BookingRepository.SavedBooking;
import com.wokandroll.back.booking.repository.BookingRepository.TableRow;
import com.wokandroll.back.booking.service.BookingService.BookingResult;
import com.wokandroll.back.cafe.repository.CafeRepository.CafeRow;
import com.wokandroll.back.common.error.ApiException;
import com.wokandroll.back.order.service.OrderNumberGenerator;
import com.wokandroll.back.order.service.RequestHasher;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.PlatformTransactionManager;

/** Table choice, number retry and idempotency of the booking service (#174), without a database. */
class BookingServiceTest {

  private static final LocalDate DAY = LocalDate.of(2026, 11, 28);
  private static final LocalTime HALF_PAST_7 = LocalTime.of(19, 30);

  private final BookingValidator validator = mock(BookingValidator.class);
  private final BookingRepository repository = mock(BookingRepository.class);
  private final RequestHasher hasher = new RequestHasher();
  private final BookingService service =
      new BookingService(
          validator,
          repository,
          new OrderNumberGenerator(),
          hasher,
          mock(PlatformTransactionManager.class));

  private final CafeRow cafe =
      new CafeRow(
          1,
          "UZB",
          "Wok & Roll Chilanzar",
          "Tashkent",
          "12 Bunyodkor Ave, Tashkent",
          null,
          LocalTime.of(10, 0),
          LocalTime.of(22, 0),
          5,
          "Asia/Tashkent",
          null,
          null);

  private final BookingRequest request =
      new BookingRequest(
          1L,
          "2026-11-28",
          "19:30",
          new BigDecimal("4"),
          "Aziz Karimov",
          "+998901234567",
          null,
          null);

  private ValidBooking valid(int guests) {
    return new ValidBooking(
        cafe, DAY, HALF_PAST_7, guests, "Aziz Karimov", "+998901234567", null, null);
  }

  private static BookingResponse response(String number, int seats) {
    return new BookingResponse(
        number,
        "CONFIRMED",
        Instant.parse("2026-11-25T15:00:00Z"),
        new BookingResponse.CafeSummary(1, "Wok & Roll Chilanzar", "12 Bunyodkor Ave, Tashkent"),
        DAY,
        HALF_PAST_7,
        LocalTime.of(21, 0),
        4,
        seats,
        "Aziz Karimov");
  }

  @Test
  void theSmallestFreeTableIsTakenAndATakenOneIsSkipped() {
    when(validator.validate(request)).thenReturn(valid(4));
    when(repository.findTables(1, 4))
        .thenReturn(List.of(new TableRow(3, 4), new TableRow(4, 4), new TableRow(5, 6)));
    when(repository.insert(any())).thenReturn(Optional.empty(), Optional.of(10L));
    when(repository.isTableTaken(3, DAY, HALF_PAST_7, "Asia/Tashkent")).thenReturn(true);
    when(repository.findResponse(anyString())).thenReturn(Optional.of(response("BK-X", 4)));

    BookingResult result = service.book(request, null, null);

    assertThat(result.replayed()).isFalse();
    ArgumentCaptor<NewBooking> rows = ArgumentCaptor.forClass(NewBooking.class);
    verify(repository, times(2)).insert(rows.capture());
    assertThat(rows.getAllValues()).extracting(NewBooking::tableId).containsExactly(3L, 4L);
    NewBooking saved = rows.getAllValues().get(1);
    assertThat(saved.bookingNumber()).matches("BK-[0-9A-HJKMNP-TV-Z]{8}");
    assertThat(saved.timeZone()).isEqualTo("Asia/Tashkent");
    assertThat(saved.requestHash()).hasSize(64);
    verify(repository).findResponse(saved.bookingNumber());
  }

  @Test
  void noFreeTableIs409WithTheTextOfTheContract() {
    when(validator.validate(request)).thenReturn(valid(8));
    when(repository.findTables(1, 8)).thenReturn(List.of(new TableRow(6, 8)));
    when(repository.insert(any())).thenReturn(Optional.empty());
    when(repository.isTableTaken(anyLong(), any(), any(), anyString())).thenReturn(true);

    assertThatThrownBy(() -> service.book(request, null, null))
        .isInstanceOfSatisfying(
            ApiException.class,
            e -> {
              assertThat(e.getStatus().value()).isEqualTo(409);
              assertThat(e.getCode()).isEqualTo("NO_TABLE_AVAILABLE");
              assertThat(e.getMessage())
                  .isEqualTo("No table for 8 guests at 19:30. Please choose another time.");
              assertThat(e.getFields()).containsOnlyKeys("time");
            });
    verify(repository, never()).findResponse(anyString());
  }

  @Test
  void aTakenNumberGetsANewNumberForTheSameTable() {
    when(validator.validate(request)).thenReturn(valid(2));
    when(repository.findTables(1, 2)).thenReturn(List.of(new TableRow(1, 2)));
    when(repository.insert(any())).thenReturn(Optional.empty(), Optional.of(11L));
    when(repository.isTableTaken(anyLong(), any(), any(), anyString())).thenReturn(false);
    when(repository.findResponse(anyString())).thenReturn(Optional.of(response("BK-Y", 2)));

    service.book(request, null, null);

    ArgumentCaptor<NewBooking> rows = ArgumentCaptor.forClass(NewBooking.class);
    verify(repository, times(2)).insert(rows.capture());
    assertThat(rows.getAllValues()).extracting(NewBooking::tableId).containsExactly(1L, 1L);
  }

  @Test
  void theSameKeyAndBodyIsAReplayWithoutANewBooking() {
    UUID key = UUID.randomUUID();
    when(repository.findByKey(key))
        .thenReturn(Optional.of(new SavedBooking("BK-FIRST000", hasher.hash(request))));
    when(repository.findResponse("BK-FIRST000"))
        .thenReturn(Optional.of(response("BK-FIRST000", 4)));

    BookingResult result = service.book(request, key, null);

    assertThat(result.replayed()).isTrue();
    assertThat(result.booking().bookingNumber()).isEqualTo("BK-FIRST000");
    verifyNoInteractions(validator);
    verify(repository, never()).insert(any());
  }

  @Test
  void theSameKeyWithAnotherBodyIs422() {
    UUID key = UUID.randomUUID();
    when(repository.findByKey(key))
        .thenReturn(Optional.of(new SavedBooking("BK-FIRST000", "0".repeat(64))));

    assertThatThrownBy(() -> service.book(request, key, null))
        .isInstanceOfSatisfying(
            ApiException.class,
            e -> {
              assertThat(e.getStatus().value()).isEqualTo(422);
              assertThat(e.getCode()).isEqualTo("IDEMPOTENCY_KEY_REUSED");
            });
  }

  @Test
  void aParallelRequestWithTheSameKeyIsReplayed() {
    UUID key = UUID.randomUUID();
    SavedBooking first = new SavedBooking("BK-FIRST000", hasher.hash(request));
    // not saved yet when the request starts, saved by the parallel request during the insert
    when(repository.findByKey(key))
        .thenReturn(Optional.empty(), Optional.of(first), Optional.of(first));
    when(validator.validate(request)).thenReturn(valid(4));
    when(repository.findTables(1, 4)).thenReturn(List.of(new TableRow(3, 4)));
    when(repository.insert(any())).thenReturn(Optional.empty());
    when(repository.findResponse("BK-FIRST000"))
        .thenReturn(Optional.of(response("BK-FIRST000", 4)));

    BookingResult result = service.book(request, key, 42L);

    assertThat(result.replayed()).isTrue();
    assertThat(result.booking().bookingNumber()).isEqualTo("BK-FIRST000");
    verify(repository, never()).isTableTaken(anyLong(), any(), any(), anyString());
  }
}
