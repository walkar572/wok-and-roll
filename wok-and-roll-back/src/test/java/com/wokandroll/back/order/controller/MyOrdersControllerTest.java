package com.wokandroll.back.order.controller;

import static org.hamcrest.Matchers.nullValue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.wokandroll.back.auth.AuthUser;
import com.wokandroll.back.auth.JwtService;
import com.wokandroll.back.auth.SecurityConfig;
import com.wokandroll.back.common.error.NotFoundException;
import com.wokandroll.back.common.web.Page;
import com.wokandroll.back.common.web.PageToken;
import com.wokandroll.back.order.dto.MyOrderSummary;
import com.wokandroll.back.order.service.MyOrdersService;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(MyOrdersController.class)
@Import(SecurityConfig.class)
class MyOrdersControllerTest {

  @Autowired private MockMvc mvc;
  @Autowired private JwtService jwt;
  @MockitoBean private MyOrdersService service;

  private String bearer(long userId) {
    return "Bearer " + jwt.createToken(new AuthUser(userId, "user@wokandroll.test", "CUSTOMER"));
  }

  @Test
  void theListHasTheShapeOfTheContractAndUsesTheIdFromTheToken() throws Exception {
    MyOrderSummary order =
        new MyOrderSummary(
            "WR-7K3M9Q2X",
            Instant.parse("2026-11-18T09:15:00Z"),
            LocalDate.of(2026, 11, 20),
            LocalTime.of(12, 30),
            "UZB",
            "UZS",
            "DELIVERY",
            "NEW",
            3,
            new BigDecimal("209.63"));
    when(service.list(42, new PageToken(20, 0))).thenReturn(new Page<>(List.of(order), null));

    mvc.perform(get("/api/v1/me/orders").header("Authorization", bearer(42)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].orderNumber").value("WR-7K3M9Q2X"))
        .andExpect(jsonPath("$.items[0].createdAt").value("2026-11-18T09:15:00Z"))
        .andExpect(jsonPath("$.items[0].orderDate").value("2026-11-20"))
        .andExpect(jsonPath("$.items[0].slotStart").value("12:30"))
        .andExpect(jsonPath("$.items[0].country").value("UZB"))
        .andExpect(jsonPath("$.items[0].currency").value("UZS"))
        .andExpect(jsonPath("$.items[0].scenario").value("DELIVERY"))
        .andExpect(jsonPath("$.items[0].status").value("NEW"))
        .andExpect(jsonPath("$.items[0].itemCount").value(3))
        .andExpect(jsonPath("$.items[0].total").value(209.63))
        .andExpect(jsonPath("$.nextPageToken").value(nullValue()));
    verify(service).list(42, new PageToken(20, 0));
  }

  @Test
  void aGuestIs401() throws Exception {
    mvc.perform(get("/api/v1/me/orders")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/v1/me/orders/WR-7K3M9Q2X")).andExpect(status().isUnauthorized());
    verifyNoInteractions(service);
  }

  @Test
  void aUserIdInTheUrlIsIgnored() throws Exception {
    when(service.list(anyLong(), any())).thenReturn(new Page<>(List.of(), null));

    mvc.perform(get("/api/v1/me/orders?userId=1").header("Authorization", bearer(42)))
        .andExpect(status().isOk());
    verify(service).list(42, new PageToken(20, 0));
  }

  @Test
  void aWrongPageSizeIs400OnPageSize() throws Exception {
    mvc.perform(get("/api/v1/me/orders?pageSize=500").header("Authorization", bearer(42)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
        .andExpect(jsonPath("$.fields.pageSize").exists());
    verifyNoInteractions(service);
  }

  @Test
  void aBrokenPageTokenIs400OnPageToken() throws Exception {
    mvc.perform(get("/api/v1/me/orders?pageToken=%25%25").header("Authorization", bearer(42)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
        .andExpect(jsonPath("$.fields.pageToken").exists());
  }

  @Test
  void anotherUsersOrderIs404NotFound() throws Exception {
    when(service.get(42, "WR-ABCDEFGH")).thenThrow(new NotFoundException("Order not found"));

    mvc.perform(get("/api/v1/me/orders/WR-ABCDEFGH").header("Authorization", bearer(42)))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("NOT_FOUND"));
  }
}
