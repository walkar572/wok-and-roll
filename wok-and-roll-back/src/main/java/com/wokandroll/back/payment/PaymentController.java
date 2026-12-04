package com.wokandroll.back.payment;

import com.wokandroll.back.common.error.ErrorResponse;
import com.wokandroll.back.payment.PaymentDtos.PaymentRequest;
import com.wokandroll.back.payment.PaymentDtos.PaymentResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** The demo online payment of an order (api-contract.md section 3.22). Public, like the order. */
@RestController
@Tag(name = "Payment")
public class PaymentController {

  private final PaymentService service;

  public PaymentController(PaymentService service) {
    this.service = service;
  }

  @PostMapping("/api/v1/orders/{orderNumber}/payment")
  @Operation(
      summary = "Pay an order by card (demo)",
      description =
          "A demo provider: no money moves. Test cards: 4242 4242 4242 4242 and 5555 5555 5555 4444"
              + " are paid, 4000 0000 0000 0002 is declined; any future expiry, any 3-digit CVC."
              + " Only the brand and the last 4 digits of the card are kept.")
  @ApiResponse(responseCode = "200", description = "Paid")
  @ApiResponse(
      responseCode = "400",
      description = "VALIDATION_ERROR: cardholder, cardNumber, expiry or cvc (not a test card too)",
      content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "402",
      description = "PAYMENT_DECLINED: the declined test card; nothing is charged",
      content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "404",
      description = "NOT_FOUND: no order with this number",
      content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "409",
      description = "ALREADY_PAID, or ORDER_NOT_PAYABLE (DONE or CANCELLED)",
      content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
  public PaymentResponse pay(
      @PathVariable String orderNumber, @Valid @RequestBody PaymentRequest request) {
    return service.pay(orderNumber, request);
  }
}
