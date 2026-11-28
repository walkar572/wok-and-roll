package com.wokandroll.back.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.matchesPattern;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.wokandroll.back.auth.AuthUser;
import com.wokandroll.back.auth.JwtService;
import com.wokandroll.back.booking.dto.BookingRequest;
import com.wokandroll.back.booking.service.BookingService;
import com.wokandroll.back.common.error.ApiException;
import com.wokandroll.back.common.time.CountryClock;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

// Runs only when CI=true: GitHub Actions sets it and has PostgreSQL 16 on localhost:5432.
// Not @Transactional: the parallel bookings must really commit. The bookings of the test café from
// today on are deleted before and after every test. The seed gives Chilanzar 6 tables: 2, 2, 4, 4,
// 6, 8 seats.
/** {@code POST /api/v1/bookings} against the real database (#174, api-contract.md §3.10). */
@SpringBootTest
@AutoConfigureMockMvc
@EnabledIfEnvironmentVariable(named = "CI", matches = "true")
class BookingApiIntegrationTest {

  @Autowired private MockMvc mvc;
  @Autowired private JdbcClient jdbc;
  @Autowired private JwtService jwt;
  @Autowired private BookingService bookingService;
  @Autowired private CountryClock countryClock;

  private long chilanzar;
  private LocalDate day;

  @BeforeEach
  void cleanCafe() {
    chilanzar =
        jdbc.sql("SELECT id FROM cafe WHERE name = 'Wok & Roll Chilanzar'")
            .query(Long.class)
            .single();
    day = countryClock.today("UZB").plusDays(3);
    deleteBookings();
  }

  @AfterEach
  void deleteBookings() {
    // Only what a test can book (today and later): the booking history of the seed
    // (V2026_11_26_0900, all in the past) stays for the admin panel tests.
    jdbc.sql("DELETE FROM booking WHERE cafe_id = :cafeId AND booking_date >= :today")
        .param("cafeId", chilanzar)
        .param("today", countryClock.today("UZB"))
        .update();
  }

  private String body(long cafeId, LocalDate date, String time, int guests) {
    return """
    {"cafeId": %d, "date": "%s", "time": "%s", "guests": %d,
     "contactName": "Test Guest", "contactPhone": "+998901234567"}
    """
        .formatted(cafeId, date, time, guests);
  }

  private ResultActions book(String time, int guests) throws Exception {
    return mvc.perform(
        post("/api/v1/bookings")
            .contentType(MediaType.APPLICATION_JSON)
            .content(body(chilanzar, day, time, guests)));
  }

  /** The bookings of the test café a test can make: today and later, not the seed's history. */
  private long bookings() {
    return jdbc.sql(
            "SELECT count(*) FROM booking WHERE cafe_id = :cafeId AND booking_date >= :today")
        .param("cafeId", chilanzar)
        .param("today", countryClock.today("UZB"))
        .query(Long.class)
        .single();
  }

  @Test
  void aGuestGetsTheSmallestFreeTableAndTheBodyOfTheContract() throws Exception {
    String answer =
        book("19:30", 3)
            .andExpect(status().isCreated())
            .andExpect(
                jsonPath("$.bookingNumber").value(matchesPattern("BK-[0-9A-HJKMNP-TV-Z]{8}")))
            .andExpect(jsonPath("$.status").value("CONFIRMED"))
            .andExpect(jsonPath("$.cafe.id").value(chilanzar))
            .andExpect(jsonPath("$.date").value(day.toString()))
            .andExpect(jsonPath("$.time").value("19:30"))
            .andExpect(jsonPath("$.endTime").value("21:00"))
            .andExpect(jsonPath("$.guests").value(3))
            .andExpect(jsonPath("$.tableSeats").value(4))
            .andReturn()
            .getResponse()
            .getContentAsString();

    String number = JsonPath.read(answer, "$.bookingNumber");
    long guestBookings =
        jdbc.sql("SELECT count(*) FROM booking WHERE booking_number = :number AND user_id IS NULL")
            .param("number", number)
            .query(Long.class)
            .single();
    assertThat(guestBookings).isEqualTo(1);
  }

  @Test
  void biggerTablesAreUsedWhenTheSmallOnesAreTakenThen409() throws Exception {
    book("19:30", 4).andExpect(status().isCreated()).andExpect(jsonPath("$.tableSeats").value(4));
    book("19:30", 4).andExpect(status().isCreated()).andExpect(jsonPath("$.tableSeats").value(4));
    book("19:30", 4).andExpect(status().isCreated()).andExpect(jsonPath("$.tableSeats").value(6));
    book("19:30", 4).andExpect(status().isCreated()).andExpect(jsonPath("$.tableSeats").value(8));

    book("19:30", 4)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("NO_TABLE_AVAILABLE"))
        .andExpect(
            jsonPath("$.message")
                .value("No table for 4 guests at 19:30. Please choose another time."));
    assertThat(bookings()).isEqualTo(4);

    // 90 minutes, end not included: 18:00-19:30 is free, 18:30-20:00 overlaps every big table
    book("18:00", 4).andExpect(status().isCreated()).andExpect(jsonPath("$.tableSeats").value(4));
    book("18:30", 4).andExpect(status().isConflict());
    // two guests still get a table of 2
    book("19:30", 2).andExpect(status().isCreated()).andExpect(jsonPath("$.tableSeats").value(2));
  }

  @Test
  void twoGuestsAtOnceForTheLastTableGetOneBookingAndOne409() throws Exception {
    BookingRequest eight =
        new BookingRequest(
            chilanzar,
            day.toString(),
            "12:00",
            new BigDecimal("8"),
            "Test Guest",
            "+998901234567",
            null,
            null);
    ExecutorService pool = Executors.newFixedThreadPool(2);
    CountDownLatch go = new CountDownLatch(1);
    List<Future<String>> futures = new ArrayList<>();
    for (int i = 0; i < 2; i++) {
      futures.add(
          pool.submit(
              () -> {
                go.await();
                try {
                  bookingService.book(eight, null, null);
                  return "OK";
                } catch (ApiException e) {
                  return e.getCode();
                }
              }));
    }
    go.countDown();
    List<String> results = new ArrayList<>();
    for (Future<String> future : futures) {
      results.add(future.get(30, TimeUnit.SECONDS));
    }
    pool.shutdown();

    assertThat(Collections.frequency(results, "OK")).isEqualTo(1);
    assertThat(Collections.frequency(results, "NO_TABLE_AVAILABLE")).isEqualTo(1);
    assertThat(bookings()).isEqualTo(1);
  }

  @Test
  void theSameKeyReturnsTheSameBookingAndAnotherBodyIs422() throws Exception {
    String key = UUID.randomUUID().toString();
    String first =
        mvc.perform(
                post("/api/v1/bookings")
                    .header("Idempotency-Key", key)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(body(chilanzar, day, "13:00", 2)))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    String number = JsonPath.read(first, "$.bookingNumber");

    mvc.perform(
            post("/api/v1/bookings")
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body(chilanzar, day, "13:00", 2)))
        .andExpect(status().isCreated())
        .andExpect(header().string("Idempotent-Replayed", "true"))
        .andExpect(jsonPath("$.bookingNumber").value(number));
    assertThat(bookings()).isEqualTo(1);

    mvc.perform(
            post("/api/v1/bookings")
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body(chilanzar, day, "13:30", 2)))
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code").value("IDEMPOTENCY_KEY_REUSED"));
  }

  @Test
  void aLoggedInCustomerIsLinkedToTheBooking() throws Exception {
    long customer =
        jdbc.sql("SELECT id FROM app_user WHERE email = 'customer@wokandroll.test'")
            .query(Long.class)
            .single();
    String token = jwt.createToken(new AuthUser(customer, "customer@wokandroll.test", "CUSTOMER"));

    String answer =
        mvc.perform(
                post("/api/v1/bookings")
                    .header("Authorization", "Bearer " + token)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(body(chilanzar, day, "14:00", 2)))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();

    String number = JsonPath.read(answer, "$.bookingNumber");
    assertThat(
            jdbc.sql("SELECT user_id FROM booking WHERE booking_number = :number")
                .param("number", number)
                .query(Long.class)
                .single())
        .isEqualTo(customer);
  }

  @Test
  void theRulesOfTheContractAreCheckedAndNothingIsSaved() throws Exception {
    LocalDate today = countryClock.today("UZB");
    mvc.perform(
            post("/api/v1/bookings")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body(chilanzar, today.minusDays(1), "19:30", 2)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("PAST_DATE"))
        .andExpect(jsonPath("$.fields.date").exists());
    mvc.perform(
            post("/api/v1/bookings")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body(chilanzar, today.plusDays(31), "19:30", 2)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
        .andExpect(jsonPath("$.fields.date").exists());
    book("19:15", 2)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fields.time").exists());
    book("21:00", 2)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fields.time").exists());
    book("19:30", 9)
        .andExpect(status().isBadRequest())
        .andExpect(
            jsonPath("$.fields.guests").value("For more than 8 guests, please call the café"));
    mvc.perform(
            post("/api/v1/bookings")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body(999_999, day, "19:30", 2)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("UNKNOWN_CAFE"));
    assertThat(bookings()).isZero();

    book("20:30", 2).andExpect(status().isCreated());
  }

  @Test
  void aBrokenTokenIs401() throws Exception {
    mvc.perform(
            post("/api/v1/bookings")
                .header("Authorization", "Bearer broken")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body(chilanzar, day, "19:30", 2)))
        .andExpect(status().isUnauthorized());
    assertThat(bookings()).isZero();
  }
}
