package com.wokandroll.back.order;

import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.wokandroll.back.common.time.CountryClock;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

// Runs only when CI=true: GitHub Actions sets it and has PostgreSQL 16 on localhost:5432.
// Locally: start the database, then run CI=true mvn verify. Each test is rolled back.
/**
 * {@code GET /api/v1/me/orders} and {@code /me/orders/{orderNumber}} against the real database
 * (#177). Two users place orders through {@code POST /api/v1/orders}, so the rows are the real
 * ones.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@EnabledIfEnvironmentVariable(named = "CI", matches = "true")
class MyOrdersApiIntegrationTest {

  @Autowired private MockMvc mvc;

  @Autowired private JdbcClient jdbc;

  @Autowired private CountryClock clock;

  @Test
  void aUserSeesOnlyOwnOrdersNewestFirstPageByPage() throws Exception {
    String aziz = register();
    String olga = register();
    String first = place(aziz, "12:00");
    String second = place(aziz, "12:30");
    String third = place(aziz, "13:00");
    place(olga, "13:30");

    String page1 =
        mvc.perform(get("/api/v1/me/orders?pageSize=2").header("Authorization", aziz))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items.length()").value(2))
            .andExpect(jsonPath("$.items[0].orderNumber").value(third))
            .andExpect(jsonPath("$.items[1].orderNumber").value(second))
            .andExpect(jsonPath("$.items[0].itemCount").value(2))
            .andExpect(jsonPath("$.items[0].total").value(138.32))
            .andExpect(jsonPath("$.items[0].currency").value("UZS"))
            .andExpect(jsonPath("$.items[0].slotStart").value("13:00"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    String token = JsonPath.read(page1, "$.nextPageToken");

    mvc.perform(
            get("/api/v1/me/orders?pageSize=2&pageToken=" + token).header("Authorization", aziz))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items.length()").value(1))
        .andExpect(jsonPath("$.items[0].orderNumber").value(first))
        .andExpect(jsonPath("$.nextPageToken").value(nullValue()));

    mvc.perform(get("/api/v1/me/orders").header("Authorization", olga))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items.length()").value(1));
  }

  @Test
  void anotherUsersOrderAndAnUnknownNumberAreTheSame404() throws Exception {
    String aziz = register();
    String olga = register();
    String number = place(aziz, "14:00");

    mvc.perform(get("/api/v1/me/orders/" + number).header("Authorization", aziz))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.orderNumber").value(number))
        .andExpect(jsonPath("$.lines[0].name").value("Salmon avocado roll"))
        .andExpect(jsonPath("$.total").value(138.32));

    String foreign =
        mvc.perform(get("/api/v1/me/orders/" + number).header("Authorization", olga))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.code").value("NOT_FOUND"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    String unknown =
        mvc.perform(get("/api/v1/me/orders/WR-00000000").header("Authorization", olga))
            .andExpect(status().isNotFound())
            .andReturn()
            .getResponse()
            .getContentAsString();
    // the same message, so the answer does not tell that the order exists
    org.assertj.core.api.Assertions.assertThat(JsonPath.<String>read(foreign, "$.message"))
        .isEqualTo(JsonPath.<String>read(unknown, "$.message"));
  }

  @Test
  void aGuestOrderIsNotInAnyList() throws Exception {
    String aziz = register();
    placeAsGuest("15:00");

    mvc.perform(get("/api/v1/me/orders").header("Authorization", aziz))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items.length()").value(0));
  }

  /** Registers a new customer and returns "Bearer <token>". */
  private String register() throws Exception {
    String email = "my-orders-" + UUID.randomUUID() + "@mail.uz";
    String body =
        mvc.perform(
                post("/api/v1/auth/register")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        """
                        {"email": "%s", "password": "secret123", "fullName": "My Orders"}
                        """
                            .formatted(email)))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return "Bearer " + JsonPath.read(body, "$.token");
  }

  private String place(String bearer, String slot) throws Exception {
    String body =
        mvc.perform(
                post("/api/v1/orders")
                    .header("Authorization", bearer)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(pickup(slot)))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return JsonPath.read(body, "$.orderNumber");
  }

  private void placeAsGuest(String slot) throws Exception {
    mvc.perform(
            post("/api/v1/orders").contentType(MediaType.APPLICATION_JSON).content(pickup(slot)))
        .andExpect(status().isCreated());
  }

  /** Two Salmon avocado rolls for pickup tomorrow: total 138.32 (see OrderApiIntegrationTest). */
  private String pickup(String slot) {
    return """
    {"country": "UZB", "orderDate": "%s", "scenario": "PICKUP", "cafeId": %d,
     "slotStart": "%s", "contactName": "Aziz Karimov", "contactPhone": "+998901234567",
     "expectedTotal": 138.32, "items": [{"productId": %d, "quantity": 2}]}
    """
        .formatted(clock.today("UZB").plusDays(1), cafeId(), slot, productId());
  }

  private long cafeId() {
    return jdbc.sql("SELECT id FROM cafe WHERE name = 'Wok & Roll Chilanzar'")
        .query(Long.class)
        .single();
  }

  private long productId() {
    return jdbc.sql("SELECT id FROM product WHERE name = 'Salmon avocado roll'")
        .query(Long.class)
        .single();
  }
}
