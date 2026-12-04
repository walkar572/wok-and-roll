package com.wokandroll.back.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.wokandroll.back.common.error.ApiException;
import com.wokandroll.back.payment.CardCheck.Card;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

class CardCheckTest {

  private static final LocalDate TODAY = LocalDate.of(2026, 11, 28);

  @Test
  void theTestCardsArePaidOrDeclinedAndOnlyTheirEndIsKept() {
    Card visa = CardCheck.check("4242 4242 4242 4242", "12/28", "123", TODAY);
    assertThat(visa).isEqualTo(new Card("VISA", "4242", false));

    Card mastercard = CardCheck.check("5555-5555-5555-4444", "11/26", "999", TODAY);
    assertThat(mastercard).isEqualTo(new Card("MASTERCARD", "4444", false));

    Card declined = CardCheck.check("4000000000000002", " 01 / 30 ", "000", TODAY);
    assertThat(declined).isEqualTo(new Card("VISA", "0002", true));
  }

  @Test
  void theLuhnChecksumIsChecked() {
    assertThat(CardCheck.luhn("4242424242424242")).isTrue();
    assertThat(CardCheck.luhn("4242424242424241")).isFalse();
    assertThat(CardCheck.luhn("79927398713")).isTrue();
  }

  @Test
  void aRealLookingCardIsNotTakenByTheDemo() {
    // 4111 1111 1111 1111 has a valid checksum, but it is not a test card of the contract
    assertThatThrownBy(() -> CardCheck.check("4111111111111111", "12/28", "123", TODAY))
        .isInstanceOfSatisfying(
            ApiException.class, e -> assertThat(e.getFields()).containsOnlyKeys("cardNumber"));
  }

  @Test
  void everyProblemIsReportedAtOnce() {
    assertThatThrownBy(() -> CardCheck.check("1234 5678", "10/26", "12", TODAY))
        .isInstanceOfSatisfying(
            ApiException.class,
            e -> {
              assertThat(e.getCode()).isEqualTo("VALIDATION_ERROR");
              assertThat(e.getFields())
                  .containsEntry("cardNumber", "Enter a valid card number")
                  .containsEntry("expiry", "The card has expired")
                  .containsKey("cvc");
            });
  }

  @Test
  void theExpiryIsMonthSlashYear() {
    assertThatThrownBy(() -> CardCheck.check("4242424242424242", "13/28", "123", TODAY))
        .isInstanceOfSatisfying(
            ApiException.class, e -> assertThat(e.getFields()).containsOnlyKeys("expiry"));
    assertThatThrownBy(() -> CardCheck.check("4242424242424242", "2028-12", "123", TODAY))
        .isInstanceOfSatisfying(
            ApiException.class, e -> assertThat(e.getFields()).containsOnlyKeys("expiry"));
    // this month is still valid
    assertThat(CardCheck.check("4242424242424242", "11/26", "123", TODAY).declined()).isFalse();
  }
}
