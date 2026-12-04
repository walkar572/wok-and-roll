package com.wokandroll.back.payment;

import com.wokandroll.back.common.error.ApiException;
import com.wokandroll.back.payment.CardCheck.Card;
import com.wokandroll.back.payment.PaymentDtos.PaymentRequest;
import com.wokandroll.back.payment.PaymentDtos.PaymentResponse;
import com.wokandroll.back.payment.PaymentRepository.OrderToPay;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The demo payment of an order (api-contract.md section 3.22): no money moves and no provider is
 * called; the test cards decide the answer. An order can be paid once, while it is NEW or
 * CONFIRMED. The card is never stored and never logged: only its brand and last 4 digits.
 */
@Service
public class PaymentService {

  private static final Logger log = LoggerFactory.getLogger(PaymentService.class);

  static final String ALREADY_PAID = "ALREADY_PAID";
  static final String ORDER_NOT_PAYABLE = "ORDER_NOT_PAYABLE";
  static final String PAYMENT_DECLINED = "PAYMENT_DECLINED";

  /** A done or cancelled order is not paid online any more. */
  private static final Set<String> PAYABLE = Set.of("NEW", "CONFIRMED");

  private final PaymentRepository repository;
  private final Clock clock;

  @Autowired
  public PaymentService(PaymentRepository repository) {
    this(repository, Clock.systemUTC());
  }

  PaymentService(PaymentRepository repository, Clock clock) {
    this.repository = repository;
    this.clock = clock;
  }

  /**
   * 400 for a card that is not valid, 404 for an unknown order, 409 for an order that is paid or
   * cannot be paid, 402 for the declined test card; otherwise the order is paid.
   */
  @Transactional
  public PaymentResponse pay(String orderNumber, PaymentRequest request) {
    Card card =
        CardCheck.check(
            request.cardNumber(), request.expiry(), request.cvc(), LocalDate.now(clock));
    OrderToPay order =
        repository
            .lock(orderNumber)
            .orElseThrow(
                () -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Order not found"));
    if ("PAID".equals(order.paymentStatus())) {
      throw new ApiException(HttpStatus.CONFLICT, ALREADY_PAID, "The order is already paid");
    }
    if (!PAYABLE.contains(order.status())) {
      throw new ApiException(
          HttpStatus.CONFLICT, ORDER_NOT_PAYABLE, "This order can no longer be paid online");
    }
    if (card.declined()) {
      log.info("Payment: order {} declined ({} test card)", orderNumber, card.brand());
      throw new ApiException(
          HttpStatus.PAYMENT_REQUIRED,
          PAYMENT_DECLINED,
          "The card was declined. Nothing was charged; try another card");
    }
    Instant paidAt = repository.markPaid(order.id(), card.brand(), card.last4());
    log.info("Payment: order {} paid by {}", orderNumber, card.brand());
    return new PaymentResponse(
        orderNumber, "PAID", paidAt, card.brand(), card.last4(), order.total(), order.currency());
  }
}
