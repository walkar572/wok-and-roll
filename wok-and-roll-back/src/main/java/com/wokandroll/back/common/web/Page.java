package com.wokandroll.back.common.web;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/** One page of a list (api-contract.md section 1.1). There is no total count on purpose. */
public record Page<T>(
    List<T> items,
    @Schema(
            nullable = true,
            description = "Copy into pageToken for the next page; null on the last")
        String nextPageToken) {}
