package com.wokandroll.back.common.web;

import com.wokandroll.back.common.error.ApiException;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Map;
import org.springframework.http.HttpStatus;

/**
 * Paging of the new lists (api-contract.md section 1.1). {@code pageSize} is 1 to 100, default 20.
 * The token is opaque for clients: today it is base64url of "offset:N", later it may become a
 * keyset without a change on the client. A wrong size or a broken token is 400 VALIDATION_ERROR.
 */
public record PageToken(int pageSize, int offset) {

  public static final int DEFAULT_SIZE = 20;
  public static final int MAX_SIZE = 100;

  private static final String PREFIX = "offset:";

  /**
   * No real list is this long. A bigger offset is refused, so offset + pageSize never overflows.
   */
  static final int MAX_OFFSET = 1_000_000;

  /**
   * Reads the two query parameters as text, so "abc" is also VALIDATION_ERROR on pageSize and not a
   * generic type error. Both may be missing.
   */
  public static PageToken of(String pageSize, String pageToken) {
    int size = pageSize == null ? DEFAULT_SIZE : parseSize(pageSize);
    return new PageToken(size, pageToken == null ? 0 : decode(pageToken));
  }

  private static int parseSize(String text) {
    int size;
    try {
      size = Integer.parseInt(text.trim());
    } catch (NumberFormatException e) {
      throw invalid("pageSize", "must be between 1 and " + MAX_SIZE);
    }
    if (size < 1 || size > MAX_SIZE) {
      throw invalid("pageSize", "must be between 1 and " + MAX_SIZE);
    }
    return size;
  }

  /** The token of the next page, or null when this page was the last one. */
  public String next(boolean hasMore) {
    return hasMore ? encode(offset + pageSize) : null;
  }

  static String encode(int offset) {
    byte[] text = (PREFIX + offset).getBytes(StandardCharsets.UTF_8);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(text);
  }

  private static int decode(String token) {
    try {
      String text = new String(Base64.getUrlDecoder().decode(token), StandardCharsets.UTF_8);
      if (!text.startsWith(PREFIX)) {
        throw invalid("pageToken", "is not valid");
      }
      int offset = Integer.parseInt(text.substring(PREFIX.length()));
      if (offset < 0 || offset > MAX_OFFSET) {
        throw invalid("pageToken", "is not valid");
      }
      return offset;
    } catch (IllegalArgumentException e) {
      // a broken base64 or a number that does not parse (NumberFormatException)
      throw invalid("pageToken", "is not valid");
    }
  }

  private static ApiException invalid(String field, String message) {
    return new ApiException(
        HttpStatus.BAD_REQUEST,
        "VALIDATION_ERROR",
        "Request validation failed",
        Map.of(field, message));
  }
}
