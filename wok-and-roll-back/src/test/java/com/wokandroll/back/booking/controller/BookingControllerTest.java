package com.wokandroll.back.booking.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.wokandroll.back.auth.AuthUser;
import com.wokandroll.back.auth.JwtService;
import com.wokandroll.back.auth.SecurityConfig;
import com.wokandroll.back.booking.dto.BookingRequest;
import com.wokandroll.back.booking.dto.BookingResponse;
import com.wokandroll.back.booking.service.BookingService;
import com.wokandroll.back.booking.service.BookingService.BookingResult;
import com.wokandroll.back.common.error.ApiException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@WebMvcTest(BookingController.class)
@Import(SecurityConfig.class)
class BookingControllerTest {

  private static final String BODY =
      """
      {"cafeId": 1, "date": "2026-11-28", "time": "19:30", "guests": 4,
       "contactName": "Aziz Karimov", "contactPhone": "+998901234567"}
      """;

  @Autowired private MockMvc mvc;
  @Autowired private JwtService jwt;
  @MockitoBean private BookingService service;

  private static final BookingResponse BOOKING =
      new BookingResponse(
          "BK-3F8K2M9P",
          "CONFIRMED",
          Instant.parse("2026-11-25T10:02:11Z"),
          new BookingResponse.CafeSummary(1, "Wok & Roll Chilanzar", "12 Bunyodkor Ave, Tashkent"),
          LocalDate.of(2026, 11, 28),
          LocalTime.of(19, 30),
          LocalTime.of(21, 0),
          4,
          4,
          "Aziz Karimov");

  private static MockHttpServletRequestBuilder booking() {
    return post("/api/v1/bookings").contentType(MediaType.APPLICATION_JSON).content(BODY);
  }

  @Test
  void aGuestGets201WithTheBodyOfTheContract() throws Exception {
    when(service.book(any(BookingRequest.class), isNull(), isNull()))
        .thenReturn(new BookingResult(BOOKING, false));

    mvc.perform(booking())
        .andExpect(status().isCreated())
        .andExpect(header().doesNotExist(BookingController.REPLAYED_HEADER))
        .andExpect(jsonPath("$.bookingNumber").value("BK-3F8K2M9P"))
        .andExpect(jsonPath("$.status").value("CONFIRMED"))
        .andExpect(jsonPath("$.createdAt").value("2026-11-25T10:02:11Z"))
        .andExpect(jsonPath("$.cafe.id").value(1))
        .andExpect(jsonPath("$.cafe.name").value("Wok & Roll Chilanzar"))
        .andExpect(jsonPath("$.date").value("2026-11-28"))
        .andExpect(jsonPath("$.time").value("19:30"))
        .andExpect(jsonPath("$.endTime").value("21:00"))
        .andExpect(jsonPath("$.guests").value(4))
        .andExpect(jsonPath("$.tableSeats").value(4))
        .andExpect(jsonPath("$.contactName").value("Aziz Karimov"));
  }

  @Test
  void theUserIdComesFromTheTokenAndTheKeyFromTheHeader() throws Exception {
    UUID key = UUID.fromString("3f2b8c1e-7a4d-4e9b-9c0a-1b2c3d4e5f60");
    when(service.book(any(BookingRequest.class), eq(key), eq(42L)))
        .thenReturn(new BookingResult(BOOKING, true));
    String token = jwt.createToken(new AuthUser(42, "aziz@mail.uz", "CUSTOMER"));

    mvc.perform(
            booking()
                .header("Authorization", "Bearer " + token)
                .header("Idempotency-Key", key.toString()))
        .andExpect(status().isCreated())
        .andExpect(header().string(BookingController.REPLAYED_HEADER, "true"));
    verify(service).book(any(BookingRequest.class), eq(key), eq(42L));
  }

  @Test
  void aKeyThatIsNotAUuidIs400() throws Exception {
    mvc.perform(booking().header("Idempotency-Key", "abc"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
        .andExpect(jsonPath("$.fields['Idempotency-Key']").exists());
    verifyNoInteractions(service);
  }

  @Test
  void aBrokenTokenIs401AndNeverAGuestBooking() throws Exception {
    mvc.perform(booking().header("Authorization", "Bearer broken"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    verifyNoInteractions(service);
  }

  @Test
  void noFreeTableIs409WithTheMessage() throws Exception {
    String text = "No table for 4 guests at 19:30. Please choose another time.";
    when(service.book(any(BookingRequest.class), isNull(), isNull()))
        .thenThrow(
            new ApiException(
                HttpStatus.CONFLICT, "NO_TABLE_AVAILABLE", text, Map.of("time", text)));

    mvc.perform(booking())
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("NO_TABLE_AVAILABLE"))
        .andExpect(jsonPath("$.message").value(text))
        .andExpect(jsonPath("$.fields.time").value(text));
  }
}
