package com.wokandroll.back.order.dto;

import com.fasterxml.jackson.annotation.JsonFormat;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;

/** One line of "My orders" (api-contract.md section 3.13). Money in the order's currency. */
public record MyOrderSummary(
    @Schema(example = "WR-7K3M9Q2X") String orderNumber,
    @Schema(example = "2026-11-18T09:15:00Z") Instant createdAt,
    @Schema(example = "2026-11-20") LocalDate orderDate,
    @Schema(type = "string", example = "12:30") @JsonFormat(pattern = "HH:mm") LocalTime slotStart,
    @Schema(example = "UZB") String country,
    @Schema(example = "UZS") String currency,
    @Schema(example = "DELIVERY") String scenario,
    @Schema(example = "NEW") String status,
    @Schema(example = "3", description = "The sum of the quantities of all lines") int itemCount,
    @Schema(example = "209.63") BigDecimal total) {}
