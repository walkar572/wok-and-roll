package com.wokandroll.back.booking.service;

import com.wokandroll.back.booking.dto.BookingRequest;
import com.wokandroll.back.booking.dto.BookingResponse;
import com.wokandroll.back.booking.repository.BookingRepository;
import com.wokandroll.back.booking.repository.BookingRepository.NewBooking;
import com.wokandroll.back.booking.repository.BookingRepository.SavedBooking;
import com.wokandroll.back.booking.repository.BookingRepository.TableRow;
import com.wokandroll.back.common.error.ApiException;
import com.wokandroll.back.order.service.OrderNumberGenerator;
import com.wokandroll.back.order.service.RequestHasher;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Books a table (#174, api-contract.md §3.10). One database transaction: validate, then try the
 * tables of the café with enough seats, the smallest first, until one is free. The database decides
 * if a table is free (exclusion constraint), so two guests can never get the same table for the
 * same time, also when they press the button at the same moment.
 *
 * <p>Idempotency as in §3.9: the same key and the same request again returns the first booking (a
 * replay); the same key with another request is {@code IDEMPOTENCY_KEY_REUSED}.
 */
@Service
public class BookingService {

  static final String NUMBER_PREFIX = "BK-";
  static final String NO_TABLE_AVAILABLE = "NO_TABLE_AVAILABLE";
  static final String IDEMPOTENCY_KEY_REUSED = "IDEMPOTENCY_KEY_REUSED";

  /** A new number is drawn when the number is taken. 32^8 numbers: one retry is already rare. */
  private static final int MAX_NUMBER_ATTEMPTS = 5;

  private final BookingValidator validator;
  private final BookingRepository repository;
  private final OrderNumberGenerator numbers;
  private final RequestHasher hasher;
  private final TransactionTemplate transaction;

  public BookingService(
      BookingValidator validator,
      BookingRepository repository,
      OrderNumberGenerator numbers,
      RequestHasher hasher,
      PlatformTransactionManager transactionManager) {
    this.validator = validator;
    this.repository = repository;
    this.numbers = numbers;
    this.hasher = hasher;
    this.transaction = new TransactionTemplate(transactionManager);
  }

  /** The booking and whether it is a replay of an earlier request with the same key. */
  public record BookingResult(BookingResponse booking, boolean replayed) {}

  /**
   * @param key the Idempotency-Key header, or null
   * @param userId the id of the logged-in user, or null for a guest
   */
  public BookingResult book(BookingRequest request, UUID key, Long userId) {
    String hash = hasher.hash(request);
    if (key != null) {
      Optional<BookingResult> replay = replay(key, hash);
      if (replay.isPresent()) {
        return replay.get();
      }
    }
    try {
      return transaction.execute(status -> create(request, key, userId, hash));
    } catch (SameKeyInProgress e) {
      // Another request with this key was saved a moment ago. Our transaction is rolled back.
      return replay(key, hash).orElseThrow(() -> e);
    }
  }

  private Optional<BookingResult> replay(UUID key, String hash) {
    Optional<SavedBooking> saved = repository.findByKey(key);
    if (saved.isEmpty()) {
      return Optional.empty();
    }
    if (!saved.get().requestHash().equals(hash)) {
      throw new ApiException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          IDEMPOTENCY_KEY_REUSED,
          "This Idempotency-Key was already used with a different request");
    }
    return repository
        .findResponse(saved.get().bookingNumber())
        .map(b -> new BookingResult(b, true));
  }

  private BookingResult create(BookingRequest request, UUID key, Long userId, String hash) {
    ValidBooking booking = validator.validate(request);
    for (TableRow table : repository.findTables(booking.cafe().id(), booking.guests())) {
      Optional<String> number = tryTable(booking, table, key, userId, hash);
      if (number.isPresent()) {
        BookingResponse saved =
            repository
                .findResponse(number.get())
                .orElseThrow(() -> new IllegalStateException("Saved booking not found"));
        return new BookingResult(saved, false);
      }
    }
    String message =
        "No table for "
            + booking.guests()
            + " guests at "
            + booking.time()
            + ". Please choose another time.";
    throw new ApiException(
        HttpStatus.CONFLICT, NO_TABLE_AVAILABLE, message, Map.of("time", message));
  }

  /**
   * Books this table. Returns the booking number, or empty if the table is taken for this time. The
   * insert never fails on a conflict (ON CONFLICT DO NOTHING), so when no row comes back this
   * method finds out why: this very key was saved by a parallel request, the table is taken, or
   * (very rarely) the number is taken and a new one is drawn.
   */
  private Optional<String> tryTable(
      ValidBooking b, TableRow table, UUID key, Long userId, String hash) {
    for (int attempt = 0; attempt < MAX_NUMBER_ATTEMPTS; attempt++) {
      String number = numbers.next(NUMBER_PREFIX);
      NewBooking row =
          new NewBooking(
              number,
              b.cafe().id(),
              table.id(),
              userId,
              b.date(),
              b.time(),
              b.cafe().timeZone(),
              b.guests(),
              b.contactName(),
              b.contactPhone(),
              b.contactEmail(),
              b.comment(),
              key,
              hash);
      if (repository.insert(row).isPresent()) {
        return Optional.of(number);
      }
      if (key != null && repository.findByKey(key).isPresent()) {
        throw new SameKeyInProgress();
      }
      if (repository.isTableTaken(table.id(), b.date(), b.time(), b.cafe().timeZone())) {
        return Optional.empty();
      }
    }
    throw new IllegalStateException("Could not find a free booking number");
  }

  /** Inside the transaction: the request with this key is already saved. Rolls the work back. */
  private static final class SameKeyInProgress extends RuntimeException {
    SameKeyInProgress() {
      super("Another request with the same Idempotency-Key was saved first", null, false, false);
    }
  }
}
