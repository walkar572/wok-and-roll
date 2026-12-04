package com.wokandroll.back.payment;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** The payment columns of an order (V2026_11_28_1000). */
@Repository
public class PaymentRepository {

  /** An order to pay, locked until the end of the transaction. */
  record OrderToPay(
      long id, String status, String paymentStatus, BigDecimal total, String currency) {}

  private final JdbcClient jdbc;

  public PaymentRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** The order, locked: two payments of one order wait for each other (one wins, one is 409). */
  Optional<OrderToPay> lock(String orderNumber) {
    return jdbc.sql(
            """
            SELECT id, status, payment_status, total, currency_code
            FROM customer_order
            WHERE order_number = :number
            FOR UPDATE
            """)
        .param("number", orderNumber)
        .query(
            (rs, i) ->
                new OrderToPay(
                    rs.getLong("id"),
                    rs.getString("status"),
                    rs.getString("payment_status"),
                    rs.getBigDecimal("total"),
                    rs.getString("currency_code").trim()))
        .optional();
  }

  /** Marks the order paid; returns the time of the payment. */
  Instant markPaid(long orderId, String brand, String last4) {
    return jdbc.sql(
            """
            UPDATE customer_order
            SET payment_status = 'PAID', paid_at = now(), card_brand = :brand,
                card_last4 = :last4, updated_at = now()
            WHERE id = :id
            RETURNING paid_at
            """)
        .param("id", orderId)
        .param("brand", brand)
        .param("last4", last4)
        .query((rs, i) -> rs.getObject("paid_at", OffsetDateTime.class).toInstant())
        .single();
  }
}
