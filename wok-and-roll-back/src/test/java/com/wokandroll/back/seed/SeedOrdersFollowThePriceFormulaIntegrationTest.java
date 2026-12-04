package com.wokandroll.back.seed;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

// Runs only when CI=true: GitHub Actions sets it and has PostgreSQL 16 on localhost:5432.
/**
 * The check query that #171 asked for: every saved order of the seeds (sales history, GBR and USA
 * history, demo customer orders) adds up with the formula of wok-and-roll-back/docs/pricing.md, so
 * the reports, the PDF and the CSV show numbers a receipt would show.
 */
@SpringBootTest
@Transactional
@EnabledIfEnvironmentVariable(named = "CI", matches = "true")
class SeedOrdersFollowThePriceFormulaIntegrationTest {

  @Autowired private JdbcClient jdbc;

  private long count(String sql) {
    return jdbc.sql(sql).query(Long.class).single();
  }

  @Test
  void thereAreSeedOrdersToCheck() {
    assertThat(count("SELECT count(*) FROM customer_order")).isGreaterThan(1000);
  }

  @Test
  void everyOrderHasAtLeastOneLineAndEveryLineAddsUp() {
    assertThat(
            count(
                """
                SELECT count(*) FROM customer_order o
                WHERE NOT EXISTS (SELECT 1 FROM order_item i WHERE i.order_id = o.id)
                """))
        .as("orders without lines")
        .isZero();
    assertThat(
            count(
                """
                SELECT count(*) FROM order_item i
                WHERE i.quantity < 1 OR i.line_total <> i.unit_price * i.quantity
                """))
        .as("lines where line_total is not unit_price x quantity")
        .isZero();
  }

  @Test
  void everyOrderTotalFollowsTheFormulaStepByStep() {
    assertThat(
            count(
                """
                SELECT count(*) FROM customer_order o
                WHERE o.subtotal <> (SELECT sum(i.line_total) FROM order_item i
                                     WHERE i.order_id = o.id)
                   OR o.vat_amount <> round(o.subtotal * o.vat_rate / 100, 2)
                   OR o.amount_incl_vat <> o.subtotal + o.vat_amount
                   OR o.discount_amount <> round(o.amount_incl_vat * o.discount_rate / 100, 2)
                   OR o.total <> o.amount_incl_vat - o.discount_amount + o.delivery_fee
                """))
        .as("orders whose saved numbers do not follow pricing.md")
        .isZero();
  }

  @Test
  void theDiscountRateIsTheTierOfTheAmountInclVat() {
    assertThat(
            count(
                """
                SELECT count(*) FROM customer_order o
                WHERE o.discount_rate <> coalesce(
                    (SELECT t.discount_rate FROM discount_threshold t
                     WHERE t.country_id = o.country_id AND t.min_amount <= o.amount_incl_vat
                     ORDER BY t.min_amount DESC
                     LIMIT 1),
                    0)
                """))
        .as("orders with a discount rate that is not the tier of the amount incl. VAT")
        .isZero();
  }

  @Test
  void pickupHasNoDeliveryFeeAndDeliveryHasItsZoneFee() {
    assertThat(
            count(
                """
                SELECT count(*) FROM customer_order o
                LEFT JOIN delivery_zone z ON z.id = o.delivery_zone_id
                WHERE (o.scenario = 'PICKUP' AND o.delivery_fee <> 0)
                   OR (o.scenario = 'DELIVERY' AND (z.id IS NULL OR o.delivery_fee <> z.fee))
                """))
        .as("orders with a wrong delivery fee")
        .isZero();
  }
}
