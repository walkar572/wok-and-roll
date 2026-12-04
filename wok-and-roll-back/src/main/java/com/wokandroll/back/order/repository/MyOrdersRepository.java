package com.wokandroll.back.order.repository;

import com.wokandroll.back.order.dto.MyOrderSummary;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * The orders of one logged-in user (api-contract.md section 3.13, #177). Every query has {@code
 * user_id = :userId}, and the id comes only from the token, so a user never sees another user's
 * order (OWASP API1). Uses the index ix_customer_order_user_created.
 */
@Repository
public class MyOrdersRepository {

  private final JdbcClient jdbc;

  public MyOrdersRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** Newest first ({@code created_at} desc, then id desc). Asks for {@code limit} rows. */
  public List<MyOrderSummary> findPage(long userId, int offset, int limit) {
    return jdbc.sql(
            """
            SELECT o.order_number, o.created_at, o.order_date, o.slot_start, c.code AS country,
                   o.currency_code, o.scenario, o.status, o.total,
                   (SELECT coalesce(sum(i.quantity), 0) FROM order_item i WHERE i.order_id = o.id)
                     AS item_count
            FROM customer_order o
            JOIN country c ON c.id = o.country_id
            WHERE o.user_id = :userId
            ORDER BY o.created_at DESC, o.id DESC
            LIMIT :limit OFFSET :offset
            """)
        .param("userId", userId)
        .param("limit", limit)
        .param("offset", offset)
        .query(
            (rs, i) ->
                new MyOrderSummary(
                    rs.getString("order_number"),
                    rs.getObject("created_at", OffsetDateTime.class).toInstant(),
                    rs.getObject("order_date", LocalDate.class),
                    rs.getObject("slot_start", LocalTime.class),
                    rs.getString("country").trim(),
                    rs.getString("currency_code").trim(),
                    rs.getString("scenario"),
                    rs.getString("status"),
                    rs.getInt("item_count"),
                    rs.getBigDecimal("total")))
        .list();
  }

  /** True only if the order exists and belongs to this user. */
  public boolean isOwner(long userId, String orderNumber) {
    return jdbc.sql(
                "SELECT count(*) FROM customer_order WHERE order_number = :number AND user_id = :userId")
            .param("number", orderNumber)
            .param("userId", userId)
            .query(Long.class)
            .single()
        > 0;
  }
}
