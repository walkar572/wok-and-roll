package com.wokandroll.back.payment;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;

/** Bodies of the demo payment of an order (api-contract.md section 3.22). */
public final class PaymentDtos {

  private PaymentDtos() {}

  /** The card. Checked and thrown away: only its brand and last 4 digits are kept. */
  @Schema(description = "A test card of the demo payment; never stored")
  public record PaymentRequest(
      @Schema(example = "Aziz Karimov")
          @NotBlank(message = "Enter the name on the card")
          @Size(min = 2, max = 100, message = "Enter the name on the card (2 to 100 characters)")
          String cardholder,
      @Schema(example = "4242 4242 4242 4242")
          @NotBlank(message = "Enter a valid card number")
          @Size(max = 30, message = "Enter a valid card number")
          String cardNumber,
      @Schema(example = "12/28")
          @NotBlank(message = "Enter the expiry as MM/YY")
          @Size(max = 7, message = "Enter the expiry as MM/YY")
          String expiry,
      @Schema(example = "123")
          @NotBlank(message = "Enter the 3 digits on the back of the card")
          @Size(max = 4, message = "Enter the 3 digits on the back of the card")
          String cvc) {

    /** Never the card in a log or an error. */
    @Override
    public String toString() {
      return "PaymentRequest[card hidden]";
    }
  }

  /** A paid order. */
  public record PaymentResponse(
      @Schema(example = "WR-7K3M9Q2X") String orderNumber,
      @Schema(example = "PAID") String paymentStatus,
      Instant paidAt,
      @Schema(example = "VISA") String cardBrand,
      @Schema(example = "4242") String cardLast4,
      @Schema(description = "The total of the order", example = "209.63") BigDecimal amount,
      @Schema(example = "UZS") String currency) {}
}
