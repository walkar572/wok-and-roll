package com.wokandroll.back.seed;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

// Runs only when CI=true, like the other database tests (PostgreSQL 16 from the workflow).
/**
 * Fingerprint of the sales history seed (#171, migration {@code V2026_11_26_2000}). The seed uses
 * {@code setseed()} and {@code random()}, so a different PostgreSQL version or setting could give
 * other rows without any error. QA and the frontend compare report numbers with this data, so CI
 * must fail at once if it ever changes. Only the 5 seed countries are counted, so history of other
 * countries added later does not break the test. If the seed is changed on purpose, update the
 * numbers here and tell QA.
 */
@SpringBootTest
@Transactional
@EnabledIfEnvironmentVariable(named = "CI", matches = "true")
class SalesHistorySeedIntegrationTest {

  private static final String SEED_ORDERS =
      " FROM customer_order o JOIN country c ON c.id = o.country_id"
          + " WHERE c.code IN ('UZB', 'KAZ', 'GEO', 'UKR', 'CHN')"
          + " AND o.order_date BETWEEN '2026-06-01' AND '2026-11-23'";

  @Autowired private JdbcClient jdbc;

  @Test
  void theSeedHas1250OrdersAnd52AreCancelled() {
    long all = jdbc.sql("SELECT count(*)" + SEED_ORDERS).query(Long.class).single();
    long cancelled =
        jdbc.sql("SELECT count(*)" + SEED_ORDERS + " AND o.status = 'CANCELLED'")
            .query(Long.class)
            .single();

    assertThat(all).isEqualTo(1250);
    assertThat(cancelled).isEqualTo(52);
  }

  @Test
  void everyCountryHas250OrdersAndTheSameSumOfTotals() {
    Map<String, Long> counts = new LinkedHashMap<>();
    Map<String, BigDecimal> sums = new LinkedHashMap<>();
    jdbc.sql(
            "SELECT c.code, count(*) AS orders, sum(o.total) AS total"
                + SEED_ORDERS
                + " GROUP BY c.code ORDER BY c.code")
        .query(
            (rs, row) -> {
              counts.put(rs.getString("code"), rs.getLong("orders"));
              return sums.put(rs.getString("code"), rs.getBigDecimal("total"));
            })
        .list();

    assertThat(counts)
        .containsOnly(
            Map.entry("CHN", 250L),
            Map.entry("GEO", 250L),
            Map.entry("KAZ", 250L),
            Map.entry("UKR", 250L),
            Map.entry("UZB", 250L));
    assertThat(sums.get("CHN")).isEqualByComparingTo("68498.67");
    assertThat(sums.get("GEO")).isEqualByComparingTo("47898.85");
    assertThat(sums.get("KAZ")).isEqualByComparingTo("57690.54");
    assertThat(sums.get("UKR")).isEqualByComparingTo("44239.09");
    assertThat(sums.get("UZB")).isEqualByComparingTo("58978.31");
  }
}
