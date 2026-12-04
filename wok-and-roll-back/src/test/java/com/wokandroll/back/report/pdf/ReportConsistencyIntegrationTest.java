package com.wokandroll.back.report.pdf;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import com.wokandroll.back.auth.AuthUser;
import com.wokandroll.back.auth.JwtService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

// Runs only when CI=true: GitHub Actions sets it and has PostgreSQL 16 on localhost:5432.
/**
 * One check for the whole report chain on the seeded sales history (#171): for the same filters the
 * JSON, the CSV and the PDF show the numbers of the reference queries of api-contract.md sections
 * 3.16 and 3.17, to the cent (#188, #189, #173). The filters: one month, three months, a period
 * without orders, and the month report of two countries.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@EnabledIfEnvironmentVariable(named = "CI", matches = "true")
class ReportConsistencyIntegrationTest {

  /** The reference query of section 3.16, word for word, with the averageCheck rule added. */
  private static final String REGION_SQL =
      """
      SELECT c.code, count(o.id) AS orders,
             coalesce(sum(o.subtotal), 0) AS subtotal, coalesce(sum(o.vat_amount), 0) AS vat,
             coalesce(sum(o.discount_amount), 0) AS discount,
             coalesce(sum(o.delivery_fee), 0) AS delivery_fee,
             coalesce(sum(o.total), 0) AS total
      FROM country c
      LEFT JOIN customer_order o
        ON o.country_id = c.id AND o.order_date BETWEEN :from AND :to AND o.status <> 'CANCELLED'
      GROUP BY c.id, c.code
      ORDER BY c.id
      """;

  /** Section 3.17: the same status rule, the month from order_date, all 12 months. */
  private static final String MONTH_SQL =
      """
      SELECT m.month, count(o.id) AS orders,
             coalesce(sum(o.subtotal), 0) AS subtotal, coalesce(sum(o.vat_amount), 0) AS vat,
             coalesce(sum(o.discount_amount), 0) AS discount,
             coalesce(sum(o.delivery_fee), 0) AS delivery_fee,
             coalesce(sum(o.total), 0) AS total
      FROM generate_series(1, 12) AS m(month)
      LEFT JOIN customer_order o
        ON o.country_id = (SELECT id FROM country WHERE code = :country)
       AND extract(YEAR FROM o.order_date) = :year
       AND extract(MONTH FROM o.order_date) = m.month
       AND o.status <> 'CANCELLED'
      GROUP BY m.month
      ORDER BY m.month
      """;

  private static final String[] MONEY = {"subtotal", "vat", "discount", "delivery_fee", "total"};
  private static final String[] JSON_MONEY = {
    "subtotal", "vat", "discount", "deliveryFee", "total"
  };

  @Autowired private MockMvc mvc;
  @Autowired private JdbcClient jdbc;
  @Autowired private JwtService jwt;
  @Autowired private ObjectMapper json;

  private String token(String role) {
    return "Bearer "
        + jwt.createToken(new AuthUser(1, role.toLowerCase() + "@wokandroll.test", role));
  }

  private byte[] body(String url) throws Exception {
    return mvc.perform(get(url).header("Authorization", token("VIEWER")))
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsByteArray();
  }

  private JsonNode jsonOf(String url) throws Exception {
    return json.readTree(body(url));
  }

  private String[] csvLines(String url) throws Exception {
    return new String(body(url), StandardCharsets.UTF_8).split("\r\n");
  }

  private static String pdfText(byte[] pdf) throws Exception {
    PdfReader reader = new PdfReader(pdf);
    try {
      PdfTextExtractor extractor = new PdfTextExtractor(reader);
      StringBuilder all = new StringBuilder();
      for (int page = 1; page <= reader.getNumberOfPages(); page++) {
        all.append(extractor.getTextFromPage(page)).append('\n');
      }
      return all.toString();
    } finally {
      reader.close();
    }
  }

  private static BigDecimal average(BigDecimal total, long orders) {
    return orders == 0
        ? new BigDecimal("0.00")
        : total.divide(BigDecimal.valueOf(orders), 2, RoundingMode.HALF_UP);
  }

  private static BigDecimal money(Object value) {
    return new BigDecimal(value.toString());
  }

  private static void assertMoney(String csvCell, JsonNode jsonValue, BigDecimal expected) {
    assertThat(jsonValue.decimalValue()).isEqualByComparingTo(expected);
    assertThat(new BigDecimal(csvCell)).isEqualByComparingTo(expected);
    assertThat(csvCell).matches("-?\\d+\\.\\d{2}");
  }

  /** Checks one region filter; returns the number of orders, so a caller can ask for data. */
  private long checkRegion(String from, String to) throws Exception {
    String query = "?from=" + from + "&to=" + to;
    JsonNode regions = jsonOf("/api/v1/reports/sales-by-region" + query).get("regions");
    String[] csv = csvLines("/api/v1/reports/sales-by-region.csv" + query);
    String pdf = pdfText(body("/api/v1/reports/sales.pdf" + query + "&country=UZB&year=2026"));
    List<Map<String, Object>> rows =
        jdbc.sql(REGION_SQL)
            .param("from", LocalDate.parse(from))
            .param("to", LocalDate.parse(to))
            .query()
            .listOfRows();

    assertThat(regions.size()).isEqualTo(rows.size());
    assertThat(csv).hasSize(1 + rows.size());
    long all = 0;
    for (int i = 0; i < rows.size(); i++) {
      Map<String, Object> row = rows.get(i);
      JsonNode region = regions.get(i);
      String[] cells = csv[i + 1].split(",", -1);
      long orders = ((Number) row.get("orders")).longValue();
      all += orders;

      assertThat(region.get("country").asText()).isEqualTo(row.get("code"));
      assertThat(cells[0]).isEqualTo(row.get("code"));
      assertThat(region.get("orders").asLong()).isEqualTo(orders);
      assertThat(Long.parseLong(cells[3])).isEqualTo(orders);
      for (int m = 0; m < MONEY.length; m++) {
        BigDecimal expected = money(row.get(MONEY[m]));
        assertMoney(cells[4 + m], region.get(JSON_MONEY[m]), expected);
        assertThat(pdf).contains(SalesPdfRenderer.money(expected));
      }
      BigDecimal averageCheck = average(money(row.get("total")), orders);
      assertMoney(cells[9], region.get("averageCheck"), averageCheck);
      assertThat(pdf).contains(SalesPdfRenderer.money(averageCheck));
      assertThat(pdf)
          .contains(region.get("countryName").asText() + " (" + region.get("currency").asText());
    }
    return all;
  }

  private void checkMonth(String country, int year) throws Exception {
    String query = "?country=" + country + "&year=" + year;
    JsonNode report = jsonOf("/api/v1/reports/sales-by-month" + query);
    JsonNode months = report.get("months");
    String[] csv = csvLines("/api/v1/reports/sales-by-month.csv" + query);
    String pdf =
        pdfText(
            body("/api/v1/reports/sales.pdf?from=2026-11-01&to=2026-11-30&" + query.substring(1)));
    List<Map<String, Object>> rows =
        jdbc.sql(MONTH_SQL).param("country", country).param("year", year).query().listOfRows();

    assertThat(rows).hasSize(12);
    assertThat(months.size()).isEqualTo(12);
    assertThat(csv).hasSize(13);
    long yearOrders = 0;
    BigDecimal[] yearMoney = {
      BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO
    };
    for (int i = 0; i < 12; i++) {
      Map<String, Object> row = rows.get(i);
      JsonNode month = months.get(i);
      String[] cells = csv[i + 1].split(",", -1);
      long orders = ((Number) row.get("orders")).longValue();
      yearOrders += orders;

      assertThat(month.get("month").asInt()).isEqualTo(i + 1);
      assertThat(cells[0]).isEqualTo(String.format("%d-%02d", year, i + 1));
      assertThat(month.get("orders").asLong()).isEqualTo(orders);
      assertThat(Long.parseLong(cells[1])).isEqualTo(orders);
      for (int m = 0; m < MONEY.length; m++) {
        BigDecimal expected = money(row.get(MONEY[m]));
        yearMoney[m] = yearMoney[m].add(expected);
        assertMoney(cells[2 + m], month.get(JSON_MONEY[m]), expected);
      }
      assertMoney(cells[7], month.get("averageCheck"), average(money(row.get("total")), orders));
      assertThat(pdf).contains(SalesPdfRenderer.money(money(row.get("total"))));
    }
    JsonNode totals = report.get("totals");
    assertThat(totals.get("orders").asLong()).isEqualTo(yearOrders);
    for (int m = 0; m < MONEY.length; m++) {
      assertThat(totals.get(JSON_MONEY[m]).decimalValue()).isEqualByComparingTo(yearMoney[m]);
      assertThat(pdf).contains(SalesPdfRenderer.money(yearMoney[m]));
    }
    assertThat(totals.get("averageCheck").decimalValue())
        .isEqualByComparingTo(average(yearMoney[4], yearOrders));
    assertThat(yearOrders).as("the seed has sales of " + country + " in " + year).isPositive();
  }

  @Test
  void oneMonthOfSalesIsTheSameInJsonCsvPdfAndSql() throws Exception {
    assertThat(checkRegion("2026-07-01", "2026-07-31")).isPositive();
  }

  @Test
  void threeMonthsOfSalesAreTheSameInJsonCsvPdfAndSql() throws Exception {
    assertThat(checkRegion("2026-06-01", "2026-08-31")).isPositive();
  }

  @Test
  void aPeriodWithoutOrdersIsZerosEverywhere() throws Exception {
    assertThat(checkRegion("2025-02-01", "2025-02-28")).isZero();
  }

  @Test
  void theMonthReportOfTwoCountriesIsTheSameInJsonCsvPdfAndSql() throws Exception {
    checkMonth("UZB", 2026);
    checkMonth("KAZ", 2026);
  }

  @Test
  void onlyViewerAndAdminGetTheReports() throws Exception {
    String pdf = "/api/v1/reports/sales.pdf?from=2026-11-01&to=2026-11-30&country=UZB&year=2026";
    for (String url :
        new String[] {
          pdf,
          "/api/v1/reports/sales-by-region?from=2026-11-01&to=2026-11-30",
          "/api/v1/reports/sales-by-month.csv?country=UZB&year=2026"
        }) {
      mvc.perform(get(url))
          .andExpect(status().isUnauthorized())
          .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
      for (String role : new String[] {"CUSTOMER", "STAFF"}) {
        mvc.perform(get(url).header("Authorization", token(role)))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("FORBIDDEN"));
      }
      for (String role : new String[] {"VIEWER", "ADMIN"}) {
        mvc.perform(get(url).header("Authorization", token(role))).andExpect(status().isOk());
      }
    }
    mvc.perform(
            get("/api/v1/reports/sales.pdf?from=2026-11-30&to=2026-11-01&country=UZB&year=2026")
                .header("Authorization", token("VIEWER")))
        .andExpect(status().isBadRequest());
  }
}
