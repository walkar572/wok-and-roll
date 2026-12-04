package com.wokandroll.back.order.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.wokandroll.back.common.error.NotFoundException;
import com.wokandroll.back.common.web.Page;
import com.wokandroll.back.common.web.PageToken;
import com.wokandroll.back.order.dto.MyOrderSummary;
import com.wokandroll.back.order.repository.MyOrdersRepository;
import com.wokandroll.back.order.repository.OrderRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class MyOrdersServiceTest {

  private final MyOrdersRepository mine = mock(MyOrdersRepository.class);
  private final OrderRepository orders = mock(OrderRepository.class);
  private final MyOrdersService service = new MyOrdersService(mine, orders);

  private static MyOrderSummary order(int n) {
    return new MyOrderSummary(
        "WR-0000000" + n,
        Instant.parse("2026-11-18T09:15:00Z"),
        LocalDate.of(2026, 11, 20),
        LocalTime.of(12, 30),
        "UZB",
        "UZS",
        "PICKUP",
        "NEW",
        2,
        new BigDecimal("138.32"));
  }

  private static List<MyOrderSummary> orders(int count) {
    return IntStream.range(0, count).mapToObj(MyOrdersServiceTest::order).toList();
  }

  @Test
  void oneExtraRowMeansThereIsANextPage() {
    when(mine.findPage(7, 0, 3)).thenReturn(orders(3));

    Page<MyOrderSummary> page = service.list(7, PageToken.of("2", null));

    assertThat(page.items()).hasSize(2);
    assertThat(page.nextPageToken()).isNotNull();
    assertThat(PageToken.of("2", page.nextPageToken()).offset()).isEqualTo(2);
  }

  @Test
  void theLastPageHasNoToken() {
    when(mine.findPage(7, 0, 3)).thenReturn(orders(2));

    Page<MyOrderSummary> page = service.list(7, PageToken.of("2", null));

    assertThat(page.items()).hasSize(2);
    assertThat(page.nextPageToken()).isNull();
  }

  @Test
  void anotherUsersOrderIsNotFoundAndIsNeverRead() {
    when(mine.isOwner(7, "WR-ABCDEFGH")).thenReturn(false);

    assertThatThrownBy(() -> service.get(7, "WR-ABCDEFGH")).isInstanceOf(NotFoundException.class);
    verifyNoInteractions(orders);
  }
}
