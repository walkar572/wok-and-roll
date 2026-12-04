package com.wokandroll.back.order.service;

import com.wokandroll.back.common.error.NotFoundException;
import com.wokandroll.back.common.web.Page;
import com.wokandroll.back.common.web.PageToken;
import com.wokandroll.back.order.dto.MyOrderSummary;
import com.wokandroll.back.order.dto.OrderResponse;
import com.wokandroll.back.order.repository.MyOrdersRepository;
import com.wokandroll.back.order.repository.OrderRepository;
import java.util.List;
import org.springframework.stereotype.Service;

/** "My orders" (api-contract.md section 3.13, #177). The user id always comes from the token. */
@Service
public class MyOrdersService {

  private final MyOrdersRepository mine;
  private final OrderRepository orders;

  public MyOrdersService(MyOrdersRepository mine, OrderRepository orders) {
    this.mine = mine;
    this.orders = orders;
  }

  /** One page, newest first. One extra row tells if there is a next page, no count query. */
  public Page<MyOrderSummary> list(long userId, PageToken page) {
    List<MyOrderSummary> rows = mine.findPage(userId, page.offset(), page.pageSize() + 1);
    boolean hasMore = rows.size() > page.pageSize();
    List<MyOrderSummary> items = hasMore ? rows.subList(0, page.pageSize()) : rows;
    return new Page<>(List.copyOf(items), page.next(hasMore));
  }

  /**
   * The same body as the 201 of POST /orders. Another user's order and an unknown number give the
   * same 404, so the API does not tell that the order exists (OWASP API1).
   */
  public OrderResponse get(long userId, String orderNumber) {
    if (!mine.isOwner(userId, orderNumber)) {
      throw new NotFoundException("Order not found");
    }
    return orders
        .findResponse(orderNumber)
        .orElseThrow(() -> new NotFoundException("Order not found"));
  }
}
