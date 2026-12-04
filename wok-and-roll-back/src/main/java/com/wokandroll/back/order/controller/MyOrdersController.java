package com.wokandroll.back.order.controller;

import com.wokandroll.back.auth.AuthUser;
import com.wokandroll.back.auth.SecurityConfig;
import com.wokandroll.back.common.error.ErrorResponse;
import com.wokandroll.back.common.web.Page;
import com.wokandroll.back.common.web.PageToken;
import com.wokandroll.back.order.dto.MyOrderSummary;
import com.wokandroll.back.order.dto.OrderResponse;
import com.wokandroll.back.order.service.MyOrdersService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Order history of the logged-in user (api-contract.md section 3.13, #177). There is no user id in
 * the URL: it comes only from the token. SecurityConfig already makes /me/** need a login (401).
 */
@RestController
@RequestMapping("/api/v1/me/orders")
@Tag(name = "My orders")
public class MyOrdersController {

  private final MyOrdersService service;

  public MyOrdersController(MyOrdersService service) {
    this.service = service;
  }

  @GetMapping
  @Operation(
      summary = "My orders, newest first, with paging",
      security = @SecurityRequirement(name = SecurityConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "One page of my orders")
  @ApiResponse(
      responseCode = "400",
      description = "VALIDATION_ERROR: pageSize not 1-100 or a broken pageToken",
      content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "401",
      description = "UNAUTHORIZED",
      content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
  public Page<MyOrderSummary> list(
      @AuthenticationPrincipal AuthUser current,
      @Parameter(description = "1 to 100, default 20") @RequestParam(required = false)
          String pageSize,
      @Parameter(description = "nextPageToken of the previous page") @RequestParam(required = false)
          String pageToken) {
    return service.list(current.id(), PageToken.of(pageSize, pageToken));
  }

  @GetMapping("/{orderNumber}")
  @Operation(
      summary = "One of my orders, the same body as the 201 of POST /orders",
      security = @SecurityRequirement(name = SecurityConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The order with its lines and totals")
  @ApiResponse(
      responseCode = "401",
      description = "UNAUTHORIZED",
      content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "404",
      description = "NOT_FOUND: unknown number or another user's order (the same answer)",
      content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
  public OrderResponse get(
      @AuthenticationPrincipal AuthUser current,
      @Parameter(example = "WR-7K3M9Q2X") @PathVariable String orderNumber) {
    return service.get(current.id(), orderNumber);
  }
}
