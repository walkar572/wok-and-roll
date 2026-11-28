package com.wokandroll.back.booking.dto;

import com.fasterxml.jackson.annotation.JsonFormat;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;

/** Response {@code 201} of {@code POST /api/v1/bookings} (api-contract.md §3.10). */
@Schema(description = "A confirmed booking")
public record BookingResponse(
    @Schema(example = "BK-3F8K2M9P") String bookingNumber,
    @Schema(example = "CONFIRMED") String status,
    @Schema(example = "2026-11-18T10:02:11Z") Instant createdAt,
    CafeSummary cafe,
    @Schema(example = "2026-11-21") LocalDate date,
    @Schema(type = "string", example = "19:30") @JsonFormat(pattern = "HH:mm") LocalTime time,
    @Schema(type = "string", example = "21:00") @JsonFormat(pattern = "HH:mm") LocalTime endTime,
    @Schema(example = "4") int guests,
    @Schema(example = "4", description = "Seats of the table that was given") int tableSeats,
    @Schema(example = "Aziz Karimov") String contactName) {

  /** The café of the booking. */
  public record CafeSummary(
      @Schema(example = "1") long id,
      @Schema(example = "Wok & Roll Chilanzar") String name,
      @Schema(example = "12 Bunyodkor Ave, Tashkent") String address) {}
}
