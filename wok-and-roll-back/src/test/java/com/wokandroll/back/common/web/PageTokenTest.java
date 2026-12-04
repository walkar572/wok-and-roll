package com.wokandroll.back.common.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.wokandroll.back.common.error.ApiException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** Paging rules of api-contract.md section 1.1. */
class PageTokenTest {

  @Test
  void withoutParametersItIsTheFirstPageOf20() {
    assertThat(PageToken.of(null, null)).isEqualTo(new PageToken(20, 0));
  }

  @Test
  void theNextTokenPointsToTheNextOffsetAndIsReadBack() {
    PageToken first = PageToken.of("10", null);

    String next = first.next(true);

    assertThat(next).doesNotContain("=", "+", "/");
    assertThat(PageToken.of("10", next)).isEqualTo(new PageToken(10, 10));
    assertThat(first.next(false)).isNull();
  }

  @ParameterizedTest
  @ValueSource(strings = {"0", "101", "-1", "abc", "1.5", ""})
  void aWrongPageSizeIsValidationErrorOnPageSize(String size) {
    assertThatThrownBy(() -> PageToken.of(size, null))
        .isInstanceOfSatisfying(
            ApiException.class,
            e -> {
              assertThat(e.getCode()).isEqualTo("VALIDATION_ERROR");
              assertThat(e.getFields()).containsOnlyKeys("pageSize");
            });
  }

  @Test
  void oneAndOneHundredAreAllowed() {
    assertThat(PageToken.of("1", null).pageSize()).isEqualTo(1);
    assertThat(PageToken.of("100", null).pageSize()).isEqualTo(100);
  }

  @Test
  void anOffsetAboveTheLimitIsRefusedSoNextCannotOverflow() {
    String atLimit = PageToken.encode(PageToken.MAX_OFFSET);
    String aboveLimit = PageToken.encode(PageToken.MAX_OFFSET + 1);
    String nearIntMax = PageToken.encode(Integer.MAX_VALUE - 5);

    assertThat(PageToken.of("100", atLimit).offset()).isEqualTo(PageToken.MAX_OFFSET);
    for (String token : new String[] {aboveLimit, nearIntMax}) {
      assertThatThrownBy(() -> PageToken.of("100", token))
          .isInstanceOfSatisfying(
              ApiException.class,
              e -> {
                assertThat(e.getCode()).isEqualTo("VALIDATION_ERROR");
                assertThat(e.getFields()).containsOnlyKeys("pageToken");
              });
    }
  }

  @ParameterizedTest
  @ValueSource(strings = {"%%%", "aGVsbG8", "b2Zmc2V0Oi0x", "b2Zmc2V0OmFiYw"})
  void aBrokenTokenIsValidationErrorOnPageToken(String token) {
    // not base64, "hello", "offset:-1", "offset:abc"
    assertThatThrownBy(() -> PageToken.of(null, token))
        .isInstanceOfSatisfying(
            ApiException.class,
            e -> {
              assertThat(e.getCode()).isEqualTo("VALIDATION_ERROR");
              assertThat(e.getFields()).containsOnlyKeys("pageToken");
            });
  }
}
