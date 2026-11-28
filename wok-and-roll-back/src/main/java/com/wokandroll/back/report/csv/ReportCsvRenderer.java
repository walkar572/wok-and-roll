package com.wokandroll.back.report.csv;

import com.wokandroll.back.report.dto.MonthSales;
import com.wokandroll.back.report.dto.RegionSales;
import com.wokandroll.back.report.dto.SalesByMonthResponse;
import com.wokandroll.back.report.dto.SalesByRegionResponse;
import java.nio.charset.StandardCharsets;
import org.springframework.stereotype.Component;

/**
 * Writes the two reports as CSV (api-contract.md section 3.19, #172). It only formats the response
 * objects of {@code ReportService}, so the numbers are the same as in the JSON and the PDF.
 */
@Component
public class ReportCsvRenderer {

  static final String REGION_HEADER =
      "country,countryName,currency,orders,subtotal,vat,discount,deliveryFee,total,averageCheck";
  static final String MONTH_HEADER =
      "month,orders,subtotal,vat,discount,deliveryFee,total,averageCheck";

  public byte[] salesByRegion(SalesByRegionResponse report) {
    StringBuilder csv = new StringBuilder(REGION_HEADER).append(CsvFormat.LINE_END);
    for (RegionSales r : report.regions()) {
      csv.append(
          CsvFormat.line(
              CsvFormat.text(r.country()),
              CsvFormat.text(r.countryName()),
              CsvFormat.text(r.currency()),
              CsvFormat.whole(r.orders()),
              CsvFormat.money(r.subtotal()),
              CsvFormat.money(r.vat()),
              CsvFormat.money(r.discount()),
              CsvFormat.money(r.deliveryFee()),
              CsvFormat.money(r.total()),
              CsvFormat.money(r.averageCheck())));
    }
    return csv.toString().getBytes(StandardCharsets.UTF_8);
  }

  public byte[] salesByMonth(SalesByMonthResponse report) {
    StringBuilder csv = new StringBuilder(MONTH_HEADER).append(CsvFormat.LINE_END);
    for (MonthSales m : report.months()) {
      csv.append(
          CsvFormat.line(
              CsvFormat.text(String.format("%d-%02d", report.year(), m.month())),
              CsvFormat.whole(m.orders()),
              CsvFormat.money(m.subtotal()),
              CsvFormat.money(m.vat()),
              CsvFormat.money(m.discount()),
              CsvFormat.money(m.deliveryFee()),
              CsvFormat.money(m.total()),
              CsvFormat.money(m.averageCheck())));
    }
    return csv.toString().getBytes(StandardCharsets.UTF_8);
  }
}
