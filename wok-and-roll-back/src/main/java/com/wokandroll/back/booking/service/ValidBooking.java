package com.wokandroll.back.booking.service;

import com.wokandroll.back.cafe.repository.CafeRepository.CafeRow;
import java.time.LocalDate;
import java.time.LocalTime;

/** A checked booking request: trimmed texts, the active café, local date and time. */
public record ValidBooking(
    CafeRow cafe,
    LocalDate date,
    LocalTime time,
    int guests,
    String contactName,
    String contactPhone,
    String contactEmail,
    String comment) {}
