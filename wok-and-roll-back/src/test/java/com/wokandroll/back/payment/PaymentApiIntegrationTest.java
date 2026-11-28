package com.wokandroll.back.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.wokandroll.back.common.time.CountryClock;
import com.wokandroll.back.order.dto.OrderResponse.PaymentSummary;
import com.wokandroll.back.order.repository.OrderRepository;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

/**
 * {@code POST /api/v1/orders/{orderNumber}/payment} (api-contract.md section 3.22) on the seed: a
 * guest places an order (2 x Salmon avocado roll, pickup, total 138.32 UZS) and pays it with the
 * test cards. Each test is rolled back.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@EnabledIfEnvironmentVariable(named = "CI", matches = "true")
class PaymentApiIntegrationTest {

  private static final String VISA = "4242 4242 4242 4242";
  private static final String DECLINED = "4000 0000 0000 0002";

  @Autowired private MockMvc mvc;
  @Autowired private JdbcClient jdbc;
  @Autowired private CountryClock clock;
  @Autowired private OrderRepository orders;

  @Test
  void aGuestPaysWithTheTestCardAndOnlyTheBrandAndTheLastDigitsAreKept() throws Exception {
    String number = placeOrder();

    pay(number, card(VISA))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.orderNumber").value(number))
        .andExpect(jsonPath("$.paymentStatus").value("PAID"))
        .andExpect(jsonPath("$.paidAt").exists())
        .andExpect(jsonPath("$.cardBrand").value("VISA"))
        .andExpect(jsonPath("$.cardLast4").value("4242"))
        .andExpect(jsonPath("$.amount").value(138.32))
        .andExpect(jsonPath("$.currency").value("UZS"));

    Map<String, Object> row =
        jdbc.sql(
                "SELECT payment_status, card_brand, card_last4 FROM customer_order"
                    + " WHERE order_number = :n")
            .param("n", number)
            .query()
            .singleRow();
    assertThat(row)
        .containsEntry("payment_status", "PAID")
        .containsEntry("card_brand", "VISA")
        .containsEntry("card_last4", "4242");
    // the order of the API has it too (success page, My orders, admin panel)
    PaymentSummary payment = payment(number);
    assertThat(payment.status()).isEqualTo("PAID");
    assertThat(payment.cardLast4()).isEqualTo("4242");
    assertThat(payment.paidAt()).isNotNull();
  }

  @Test
  void aNewOrderIsUnpaid() throws Exception {
    PaymentSummary payment = payment(placeOrder());
    assertThat(payment.status()).isEqualTo("UNPAID");
    assertThat(payment.paidAt()).isNull();
    assertThat(payment.cardLast4()).isNull();
  }

  @Test
  void anOrderIsPaidOnce() throws Exception {
    String number = placeOrder();
    pay(number, card(VISA)).andExpect(status().isOk());
    pay(number, card(VISA))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("ALREADY_PAID"));
  }

  @Test
  void theDeclinedCardIs402AndTheOrderStaysUnpaid() throws Exception {
    String number = placeOrder();
    pay(number, card(DECLINED))
        .andExpect(status().isPaymentRequired())
        .andExpect(jsonPath("$.code").value("PAYMENT_DECLINED"));
    assertThat(payment(number).status()).isEqualTo("UNPAID");
    // another card after it is fine
    pay(number, card("5555 5555 5555 4444"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.cardBrand").value("MASTERCARD"));
  }

  @Test
  void aCancelledOrderCannotBePaid() throws Exception {
    String number = placeOrder();
    jdbc.sql("UPDATE customer_order SET status = 'CANCELLED' WHERE order_number = :n")
        .param("n", number)
        .update();
    pay(number, card(VISA))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("ORDER_NOT_PAYABLE"));
  }

  @Test
  void aCardThatIsNotValidIs400WithItsFields() throws Exception {
    String number = placeOrder();
    pay(
            number,
            """
            {"cardholder": "Aziz Karimov", "cardNumber": "4242 4242 4242 4241",
             "expiry": "01/20", "cvc": "12"}
            """)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
        .andExpect(jsonPath("$.fields.cardNumber").exists())
        .andExpect(jsonPath("$.fields.expiry").value("The card has expired"))
        .andExpect(jsonPath("$.fields.cvc").exists());
    pay(number, "{\"cardNumber\": \"4242424242424242\", \"expiry\": \"12/28\", \"cvc\": \"123\"}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fields.cardholder").exists());
    // a real-looking card is not taken by the demo
    pay(number, card("4111 1111 1111 1111"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fields.cardNumber").exists());
    assertThat(payment(number).status()).isEqualTo("UNPAID");
  }

  @Test
  void anUnknownOrderIs404() throws Exception {
    pay("WR-00000000", card(VISA))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("NOT_FOUND"));
  }

  // ---- helpers -----------------------------------------------------------------------------

  private static String card(String number) {
    return """
    {"cardholder": "Aziz Karimov", "cardNumber": "%s", "expiry": "12/28", "cvc": "123"}
    """
        .formatted(number);
  }

  private ResultActions pay(String orderNumber, String body) throws Exception {
    return mvc.perform(
        post("/api/v1/orders/" + orderNumber + "/payment")
            .contentType(MediaType.APPLICATION_JSON)
            .content(body));
  }

  private PaymentSummary payment(String orderNumber) {
    return orders.findResponse(orderNumber).orElseThrow().payment();
  }

  /** A pickup order of a guest for tomorrow, 12:30: 2 x Salmon avocado roll, total 138.32. */
  private String placeOrder() throws Exception {
    long cafeId =
        jdbc.sql("SELECT id FROM cafe WHERE name = 'Wok & Roll Chilanzar'")
            .query(Long.class)
            .single();
    long productId =
        jdbc.sql("SELECT id FROM product WHERE name = 'Salmon avocado roll'")
            .query(Long.class)
            .single();
    String json =
        """
        {"country": "UZB", "orderDate": "%s", "scenario": "PICKUP", "cafeId": %d,
         "slotStart": "12:30", "contactName": "Aziz Karimov", "contactPhone": "+998901234567",
         "expectedTotal": 138.32, "items": [{"productId": %d, "quantity": 2}]}
        """
            .formatted(clock.today("UZB").plusDays(1), cafeId, productId);
    String body =
        mvc.perform(post("/api/v1/orders").contentType(MediaType.APPLICATION_JSON).content(json))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return JsonPath.read(body, "$.orderNumber");
  }
}
