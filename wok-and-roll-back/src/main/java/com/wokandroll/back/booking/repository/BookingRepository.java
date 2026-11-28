package com.wokandroll.back.booking.repository;

import com.wokandroll.back.booking.dto.BookingResponse;
import com.wokandroll.back.booking.service.BookingRules;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Plain SQL of the table booking (#174, api-contract.md §3.10): the tables of a café, the insert of
 * a booking and the read of a saved booking as the response of the API.
 *
 * <p>The 90 minutes of a booking are stored as {@code during}, a range of absolute times built in
 * the café's time zone. The exclusion constraint {@code ex_booking_table_time} refuses a second
 * confirmed booking of the same table for an overlapping time, also when two guests book at the
 * same moment.
 */
@Repository
public class BookingRepository {

  /** Length of a booking. The SQL below uses the same 90 minutes. */
  public static final int LENGTH_MINUTES = BookingRules.DURATION_MINUTES;

  // [start, start + 90 minutes) in the café's time zone. The end is not included, so a booking at
  // 21:00 does not overlap a booking from 19:30 to 21:00.
  private static final String DURING =
      """
      tstzrange(
          (CAST(:date AS date) + CAST(:time AS time)) AT TIME ZONE :timeZone,
          (CAST(:date AS date) + CAST(:time AS time) + INTERVAL '90 minutes') AT TIME ZONE :timeZone,
          '[)')
      """;

  // ON CONFLICT DO NOTHING without a target covers the exclusion constraint and both unique keys
  // (booking_number, idempotency_key). The statement never fails on a conflict, so the transaction
  // stays usable and the service can try the next table without a savepoint. No row back means
  // the table is taken (or, very rarely, the number or the key); the service finds out which.
  private static final String INSERT_SQL =
      """
      INSERT INTO booking (
          booking_number, cafe_id, table_id, user_id, booking_date, start_time, during, guests,
          contact_name, contact_phone, contact_email, comment, idempotency_key, request_hash)
      VALUES (
          :number, :cafeId, :tableId, :userId, :date, :time,
      """
          + DURING
          + """
              , :guests, :contactName, :contactPhone, :contactEmail, :comment, CAST(:key AS uuid),
              :hash)
          ON CONFLICT DO NOTHING
          RETURNING id
          """;

  private static final String TABLE_TAKEN_SQL =
      """
      SELECT EXISTS (
          SELECT 1 FROM booking
          WHERE table_id = :tableId AND status = 'CONFIRMED' AND during &&
      """
          + DURING
          + ")";

  private static final String BOOKING_BY_NUMBER_SQL =
      """
      SELECT b.booking_number, b.status, b.created_at, cf.id AS cafe_id, cf.name AS cafe_name,
             cf.address AS cafe_address, b.booking_date, b.start_time, b.guests, t.seats,
             b.contact_name
      FROM booking b
      JOIN cafe cf ON cf.id = b.cafe_id
      JOIN cafe_table t ON t.id = b.table_id
      WHERE b.booking_number = :number
      """;

  private final JdbcClient jdbc;

  public BookingRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** One table of a café. */
  public record TableRow(long id, int seats) {}

  /** The number and the request hash of a saved booking. */
  public record SavedBooking(String bookingNumber, String requestHash) {}

  /** A booking to insert. Date and time are local to the café; the zone builds {@code during}. */
  public record NewBooking(
      String bookingNumber,
      long cafeId,
      long tableId,
      Long userId,
      LocalDate date,
      LocalTime time,
      String timeZone,
      int guests,
      String contactName,
      String contactPhone,
      String contactEmail,
      String comment,
      UUID idempotencyKey,
      String requestHash) {}

  /** The tables of the café with enough seats, the smallest first (then by id). */
  public List<TableRow> findTables(long cafeId, int guests) {
    return jdbc.sql(
            """
            SELECT id, seats FROM cafe_table
            WHERE cafe_id = :cafeId AND seats >= :guests
            ORDER BY seats, id
            """)
        .param("cafeId", cafeId)
        .param("guests", guests)
        .query((rs, i) -> new TableRow(rs.getLong("id"), rs.getInt("seats")))
        .list();
  }

  /** Inserts the booking. Returns its id, or empty when nothing was inserted (a conflict). */
  public Optional<Long> insert(NewBooking b) {
    return jdbc.sql(INSERT_SQL)
        .param("number", b.bookingNumber())
        .param("cafeId", b.cafeId())
        .param("tableId", b.tableId())
        .param("userId", b.userId())
        .param("date", b.date())
        .param("time", b.time())
        .param("timeZone", b.timeZone())
        .param("guests", b.guests())
        .param("contactName", b.contactName())
        .param("contactPhone", b.contactPhone())
        .param("contactEmail", b.contactEmail())
        .param("comment", b.comment())
        .param("key", b.idempotencyKey() == null ? null : b.idempotencyKey().toString())
        .param("hash", b.requestHash())
        .query(Long.class)
        .optional();
  }

  /** True if the table has a confirmed booking that overlaps these 90 minutes. */
  public boolean isTableTaken(long tableId, LocalDate date, LocalTime time, String timeZone) {
    return jdbc.sql(TABLE_TAKEN_SQL)
        .param("tableId", tableId)
        .param("date", date)
        .param("time", time)
        .param("timeZone", timeZone)
        .query(Boolean.class)
        .single();
  }

  /** A saved booking with this idempotency key: its number and the hash of its request. */
  public Optional<SavedBooking> findByKey(UUID key) {
    return jdbc.sql(
            "SELECT booking_number, request_hash FROM booking WHERE idempotency_key ="
                + " CAST(:key AS uuid)")
        .param("key", key.toString())
        .query(
            (rs, i) ->
                new SavedBooking(rs.getString("booking_number"), rs.getString("request_hash")))
        .optional();
  }

  /** The saved booking as the API response. */
  public Optional<BookingResponse> findResponse(String bookingNumber) {
    return jdbc.sql(BOOKING_BY_NUMBER_SQL)
        .param("number", bookingNumber)
        .query(
            (rs, i) -> {
              LocalTime start = rs.getObject("start_time", LocalTime.class);
              return new BookingResponse(
                  rs.getString("booking_number"),
                  rs.getString("status"),
                  rs.getObject("created_at", OffsetDateTime.class).toInstant(),
                  new BookingResponse.CafeSummary(
                      rs.getLong("cafe_id"),
                      rs.getString("cafe_name"),
                      rs.getString("cafe_address")),
                  rs.getObject("booking_date", LocalDate.class),
                  start,
                  start.plusMinutes(LENGTH_MINUTES),
                  rs.getInt("guests"),
                  rs.getInt("seats"),
                  rs.getString("contact_name"));
            })
        .optional();
  }
}
