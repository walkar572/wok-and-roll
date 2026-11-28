package com.wokandroll.back.report.csv;

import static org.assertj.core.api.Assertions.assertThat;

import com.wokandroll.back.report.dto.SalesByMonthResponse;
import com.wokandroll.back.report.dto.SalesByRegionResponse;
import com.wokandroll.back.report.repository.FakeSalesReportRepository;
import com.wokandroll.back.report.repository.FakeSalesReportRepository.Order;
import com.wokandroll.back.report.service.ReportService;
import com.wokandroll.back.report.service.ReportServiceForTests;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

/** The whole CSV text of both reports, from the real ReportService over fixture orders. */
class ReportCsvRendererTest {

  private final ReportCsvRenderer renderer = new ReportCsvRenderer();

  /** Two UZB sales in November 2026 and one CANCELLED order that is not a sale. */
  private final ReportService service =
      ReportServiceForTests.at(
          "2026-11-20T09:15:00Z",
          new FakeSalesReportRepository()
              .add(
                  new Order(
                      "UZB",
                      LocalDate.of(2026, 11, 5),
                      "DONE",
                      "100.00",
                      "15.00",
                      "3.45",
                      "10.00",
                      "121.55"))
              .add(
                  new Order(
                      "UZB",
                      LocalDate.of(2026, 11, 20),
                      "NEW",
                      "200.00",
                      "30.00",
                      "11.50",
                      "0.00",
                      "218.50"))
              .add(
                  new Order(
                      "UZB",
                      LocalDate.of(2026, 11, 21),
                      "CANCELLED",
                      "999.00",
                      "0.00",
                      "0.00",
                      "0.00",
                      "999.00")));

  private static String text(byte[] csv) {
    return new String(csv, StandardCharsets.UTF_8);
  }

  @Test
  void salesByRegionHasAHeaderAndAllFiveCountriesWithCrLfLineEnds() {
    SalesByRegionResponse report =
        service.salesByRegion(LocalDate.of(2026, 11, 1), LocalDate.of(2026, 11, 30));

    assertThat(text(renderer.salesByRegion(report)))
        .isEqualTo(
            "country,countryName,currency,orders,subtotal,vat,discount,deliveryFee,total,averageCheck\r\n"
                + "UZB,Uzbekistan,UZS,2,300.00,45.00,14.95,10.00,340.05,170.03\r\n"
                + "KAZ,Kazakhstan,KZT,0,0.00,0.00,0.00,0.00,0.00,0.00\r\n"
                + "GEO,Georgia,GEL,0,0.00,0.00,0.00,0.00,0.00,0.00\r\n"
                + "UKR,Ukraine,UAH,0,0.00,0.00,0.00,0.00,0.00,0.00\r\n"
                + "CHN,China,CNY,0,0.00,0.00,0.00,0.00,0.00,0.00\r\n");
  }

  @Test
  void salesByMonthHasAHeaderAndTwelveMonthsAsYearDashMonth() {
    SalesByMonthResponse report = service.salesByMonth("UZB", 2026);

    String zero = ",0,0.00,0.00,0.00,0.00,0.00,0.00\r\n";
    assertThat(text(renderer.salesByMonth(report)))
        .isEqualTo(
            "month,orders,subtotal,vat,discount,deliveryFee,total,averageCheck\r\n"
                + "2026-01"
                + zero
                + "2026-02"
                + zero
                + "2026-03"
                + zero
                + "2026-04"
                + zero
                + "2026-05"
                + zero
                + "2026-06"
                + zero
                + "2026-07"
                + zero
                + "2026-08"
                + zero
                + "2026-09"
                + zero
                + "2026-10"
                + zero
                + "2026-11,2,300.00,45.00,14.95,10.00,340.05,170.03\r\n"
                + "2026-12"
                + zero);
  }

  @Test
  void aPeriodWithoutOrdersStillHasAllCountriesWithZeros() {
    SalesByRegionResponse report =
        service.salesByRegion(LocalDate.of(2026, 1, 1), LocalDate.of(2026, 1, 31));

    String csv = text(renderer.salesByRegion(report));
    assertThat(csv.split("\r\n")).hasSize(6);
    assertThat(csv).contains("UZB,Uzbekistan,UZS,0,0.00,0.00,0.00,0.00,0.00,0.00\r\n");
  }

  @Test
  void theFileHasNoByteOrderMarkAndEveryLineEndIsCrLf() {
    byte[] csv =
        renderer.salesByRegion(
            service.salesByRegion(LocalDate.of(2026, 11, 1), LocalDate.of(2026, 11, 30)));

    assertThat(csv[0]).isEqualTo((byte) 'c');
    String text = text(csv);
    assertThat(text.replace("\r\n", "")).doesNotContain("\n").doesNotContain("\r");
    assertThat(text).endsWith("\r\n");
  }
}
