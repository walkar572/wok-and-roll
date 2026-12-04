package com.wokandroll.back.report;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wokandroll.back.auth.AuthUser;
import com.wokandroll.back.auth.JwtService;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

// Runs only when CI=true: GitHub Actions sets it and has PostgreSQL 16 on localhost:5432.
// Locally: start the database, then run CI=true mvn verify. Each test is rolled back.
/**
 * The CSV of both reports against the JSON of the same request, on the real customer_order table
 * (#172, api-contract.md section 3.19): every number in the CSV must be the number in the JSON. The
 * test orders are in 2024 (the first year the month report accepts), so the sales history seed
 * (#171) does not fall into the period.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@EnabledIfEnvironmentVariable(named = "CI", matches = "true")
class ReportCsvApiIntegrationTest {

  private static final String REGION_QUERY = "?from=2024-03-01&to=2024-03-31";
  private static final String MONTH_QUERY = "?country=UZB&year=2024";

  @Autowired private MockMvc mvc;
  @Autowired private JdbcClient jdbc;
  @Autowired private JwtService jwt;
  @Autowired private ObjectMapper json;

  private int number;

  private String viewer() {
    return "Bearer " + jwt.createToken(new AuthUser(1, "viewer@wokandroll.test", "VIEWER"));
  }

  /** A pickup order at the first café of the country, with the money values given. */
  private void order(
      String country,
      String day,
      String status,
      String subtotal,
      String vat,
      String discount,
      String fee,
      String total) {
    jdbc.sql(
            """
            INSERT INTO customer_order (
                order_number, country_id, order_date, scenario, cafe_id, slot_start, slot_end,
                contact_name, contact_phone, currency_code, subtotal, vat_rate, vat_amount,
                amount_incl_vat, discount_rate, discount_amount, delivery_fee, total, status,
                request_hash)
            SELECT :number, c.id, :day, 'PICKUP',
                   (SELECT min(cf.id) FROM cafe cf WHERE cf.country_id = c.id),
                   TIME '12:00', TIME '12:30', 'Report Test', '+998900000000', c.currency_code,
                   :subtotal, 15.00, :vat, :inclVat, 0, :discount, :fee, :total, :status,
                   repeat('c', 64)
            FROM country c
            WHERE c.code = :country
            """)
        .param("number", "WR-T172-" + (++number))
        .param("day", LocalDate.parse(day))
        .param("subtotal", new BigDecimal(subtotal))
        .param("vat", new BigDecimal(vat))
        .param("inclVat", new BigDecimal(subtotal).add(new BigDecimal(vat)))
        .param("discount", new BigDecimal(discount))
        .param("fee", new BigDecimal(fee))
        .param("total", new BigDecimal(total))
        .param("status", status)
        .param("country", country)
        .update();
  }

  private void fixtureOrders() {
    order("UZB", "2024-03-01", "NEW", "100.00", "15.00", "3.45", "10.00", "121.55");
    order("UZB", "2024-03-31", "DONE", "200.00", "30.00", "11.50", "0.00", "218.50");
    order("UZB", "2024-03-15", "CANCELLED", "999.00", "0.00", "0.00", "0.00", "999.00");
    order("UZB", "2024-04-01", "DONE", "50.00", "7.50", "0.00", "20.00", "77.50");
    order("KAZ", "2024-03-10", "CONFIRMED", "50.00", "10.00", "0.00", "0.00", "60.00");
  }

  private String csv(String url) throws Exception {
    return mvc.perform(get(url).header("Authorization", viewer()))
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString(StandardCharsets.UTF_8);
  }

  private JsonNode jsonOf(String url) throws Exception {
    return json.readTree(
        mvc.perform(get(url).header("Authorization", viewer()))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8));
  }

  private static void assertSameMoney(String cell, JsonNode value) {
    assertThat(new BigDecimal(cell)).isEqualByComparingTo(value.decimalValue());
    // exactly 2 decimals with a dot in the CSV
    assertThat(cell).matches("-?\\d+\\.\\d{2}");
  }

  @Test
  void theRegionCsvHasTheSameNumbersAsTheJson() throws Exception {
    fixtureOrders();

    String[] lines = csv("/api/v1/reports/sales-by-region.csv" + REGION_QUERY).split("\r\n");
    JsonNode regions = jsonOf("/api/v1/reports/sales-by-region" + REGION_QUERY).get("regions");

    assertThat(lines).hasSize(1 + regions.size());
    for (int i = 0; i < regions.size(); i++) {
      JsonNode region = regions.get(i);
      String[] cells = lines[i + 1].split(",", -1);
      assertThat(cells).hasSize(10);
      assertThat(cells[0]).isEqualTo(region.get("country").asText());
      assertThat(cells[1]).isEqualTo(region.get("countryName").asText());
      assertThat(cells[2]).isEqualTo(region.get("currency").asText());
      assertThat(cells[3]).isEqualTo(region.get("orders").asText());
      assertSameMoney(cells[4], region.get("subtotal"));
      assertSameMoney(cells[5], region.get("vat"));
      assertSameMoney(cells[6], region.get("discount"));
      assertSameMoney(cells[7], region.get("deliveryFee"));
      assertSameMoney(cells[8], region.get("total"));
      assertSameMoney(cells[9], region.get("averageCheck"));
    }
    // and the values themselves: two UZB sales, the CANCELLED and the April order are left out
    assertThat(lines[1]).isEqualTo("UZB,Uzbekistan,UZS,2,300.00,45.00,14.95,10.00,340.05,170.03");
    assertThat(lines[2]).isEqualTo("KAZ,Kazakhstan,KZT,1,50.00,10.00,0.00,0.00,60.00,60.00");
  }

  @Test
  void theMonthCsvHasTheSameNumbersAsTheJson() throws Exception {
    fixtureOrders();

    String[] lines = csv("/api/v1/reports/sales-by-month.csv" + MONTH_QUERY).split("\r\n");
    JsonNode months = jsonOf("/api/v1/reports/sales-by-month" + MONTH_QUERY).get("months");

    assertThat(lines).hasSize(13);
    assertThat(months.size()).isEqualTo(12);
    for (int i = 0; i < 12; i++) {
      JsonNode month = months.get(i);
      String[] cells = lines[i + 1].split(",", -1);
      assertThat(cells).hasSize(8);
      assertThat(cells[0]).isEqualTo(String.format("2024-%02d", month.get("month").asInt()));
      assertThat(cells[1]).isEqualTo(month.get("orders").asText());
      assertSameMoney(cells[2], month.get("subtotal"));
      assertSameMoney(cells[3], month.get("vat"));
      assertSameMoney(cells[4], month.get("discount"));
      assertSameMoney(cells[5], month.get("deliveryFee"));
      assertSameMoney(cells[6], month.get("total"));
      assertSameMoney(cells[7], month.get("averageCheck"));
    }
    assertThat(lines[3]).isEqualTo("2024-03,2,300.00,45.00,14.95,10.00,340.05,170.03");
    assertThat(lines[4]).isEqualTo("2024-04,1,50.00,7.50,0.00,20.00,77.50,77.50");
  }

  @Test
  void aPeriodWithoutOrdersGivesZerosAndNoMissingRows() throws Exception {
    String[] lines =
        csv("/api/v1/reports/sales-by-region.csv?from=2024-05-01&to=2024-05-31").split("\r\n");

    // a header and one row for each of the 7 countries
    assertThat(lines).hasSize(8);
    assertThat(lines[1]).isEqualTo("UZB,Uzbekistan,UZS,0,0.00,0.00,0.00,0.00,0.00,0.00");
  }

  @Test
  void theSameParameterErrorsAsTheJson() throws Exception {
    mvc.perform(
            get("/api/v1/reports/sales-by-region.csv?from=2024-03-31&to=2024-03-01")
                .header("Authorization", viewer()))
        .andExpect(status().isBadRequest());
    mvc.perform(
            get("/api/v1/reports/sales-by-region.csv?from=2023-01-01&to=2024-12-31")
                .header("Authorization", viewer()))
        .andExpect(status().isBadRequest());
    mvc.perform(
            get("/api/v1/reports/sales-by-month.csv?country=UZB&year=1999")
                .header("Authorization", viewer()))
        .andExpect(status().isBadRequest());
  }
}
