package com.wokandroll.back.booking.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;

/**
 * Request of {@code POST /api/v1/bookings} (api-contract.md §3.10). The rules (required, ranges,
 * formats) are checked by {@code BookingValidator}, so the fields are not annotated here. The date
 * and the time are text on purpose: a wrong format must be a field problem, not an unreadable body.
 * {@code guests} is read as a decimal, so {@code 2.5} is refused and never cut to 2.
 */
@Schema(description = "Table booking")
public record BookingRequest(
    @Schema(example = "1", description = "An active café") Long cafeId,
    @Schema(type = "string", example = "2026-11-21", description = "YYYY-MM-DD") String date,
    @Schema(type = "string", example = "19:30", description = "HH:mm on a 30-minute step")
        String time,
    @Schema(type = "integer", example = "4", description = "1 to 8") BigDecimal guests,
    @Schema(example = "Aziz Karimov") String contactName,
    @Schema(example = "+998901234567") String contactPhone,
    @Schema(example = "aziz@mail.uz") String contactEmail,
    @Schema(example = "Window seat if possible") String comment) {}
