package com.wokandroll.back.report.pdf;

import static org.assertj.core.api.Assertions.assertThat;

import com.lowagie.text.pdf.PdfName;
import com.lowagie.text.pdf.PdfObject;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.PdfStream;
import com.wokandroll.back.report.dto.MonthSales;
import com.wokandroll.back.report.dto.RegionSales;
import com.wokandroll.back.report.dto.SalesByMonthResponse;
import com.wokandroll.back.report.dto.SalesByRegionResponse;
import com.wokandroll.back.report.repository.FakeSalesReportRepository;
import com.wokandroll.back.report.repository.FakeSalesReportRepository.Order;
import com.wokandroll.back.report.service.ReportService;
import com.wokandroll.back.report.service.ReportServiceForTests;
import java.awt.image.BufferedImage;
import java.math.BigDecimal;
import java.time.LocalDate;
import org.jfree.data.category.DefaultCategoryDataset;
import org.junit.jupiter.api.Test;

/** The bars of both charts are the numbers of the JSON reports (api-contract.md 3.18, #173). */
class SalesChartsTest {

  private static final LocalDate NOV_1 = LocalDate.of(2026, 11, 1);
  private static final LocalDate NOV_30 = LocalDate.of(2026, 11, 30);

  private final FakeSalesReportRepository orders =
      new FakeSalesReportRepository()
          .add(order("UZB", "2026-11-03", "NEW", "100.00", "15.00", "3.33", "12.00", "123.67"))
          .add(order("UZB", "2026-11-20", "DONE", "250.50", "37.58", "0.00", "0.00", "288.08"))
          .add(order("UZB", "2026-02-14", "DONE", "40.00", "6.00", "0.00", "5.00", "51.00"))
          .add(order("KAZ", "2026-11-10", "CONFIRMED", "70.00", "8.40", "0.00", "9.90", "88.30"));

  private final ReportService service = ReportServiceForTests.at("2026-11-20T09:15:42Z", orders);

  private static Order order(
      String country,
      String day,
      String status,
      String sub,
      String vat,
      String disc,
      String fee,
      String total) {
    return new Order(country, LocalDate.parse(day), status, sub, vat, disc, fee, total);
  }

  @Test
  void regionBarsAreTheOrdersOfEveryCountry() {
    SalesByRegionResponse regions = service.salesByRegion(NOV_1, NOV_30);

    DefaultCategoryDataset data = SalesCharts.regionData(regions);

    assertThat(data.getColumnCount()).isEqualTo(regions.regions().size());
    for (RegionSales r : regions.regions()) {
      assertThat(data.getValue(SalesCharts.ORDERS, r.countryName()).longValue())
          .isEqualTo(r.orders());
    }
    assertThat(data.getValue(SalesCharts.ORDERS, "Uzbekistan").longValue()).isEqualTo(2);
    assertThat(data.getValue(SalesCharts.ORDERS, "Kazakhstan").longValue()).isEqualTo(1);
  }

  @Test
  void monthBarsAreTheTotalsOfTheTwelveMonths() {
    SalesByMonthResponse months = service.salesByMonth("UZB", 2026);

    DefaultCategoryDataset data = SalesCharts.monthData(months);

    assertThat(data.getColumnCount()).isEqualTo(12);
    assertThat(data.getRowKey(0)).isEqualTo("UZS");
    for (MonthSales m : months.months()) {
      String label = SalesPdfRenderer.monthName(m.month()).substring(0, 3);
      assertThat((BigDecimal) data.getValue("UZS", label)).isEqualByComparingTo(m.total());
    }
    assertThat((BigDecimal) data.getValue("UZS", "Nov")).isEqualByComparingTo("411.75");
    assertThat((BigDecimal) data.getValue("UZS", "Feb")).isEqualByComparingTo("51.00");
    assertThat((BigDecimal) data.getValue("UZS", "Jan")).isEqualByComparingTo("0.00");
  }

  @Test
  void chartsAreDrawnAtTwiceTheTextWidth() {
    BufferedImage region = SalesCharts.regionChart(service.salesByRegion(NOV_1, NOV_30));
    BufferedImage month = SalesCharts.monthChart(service.salesByMonth("UZB", 2026));

    for (BufferedImage image : new BufferedImage[] {region, month}) {
      assertThat(image.getWidth()).isEqualTo(SalesCharts.WIDTH);
      assertThat(image.getHeight()).isEqualTo(SalesCharts.HEIGHT);
    }
  }

  @Test
  void aYearWithoutOrdersStillGivesBothCharts() {
    ReportService empty =
        ReportServiceForTests.at("2026-11-20T09:15:42Z", new FakeSalesReportRepository());

    assertThat(SalesCharts.monthChart(empty.salesByMonth("GEO", 2026))).isNotNull();
    assertThat(SalesCharts.regionChart(empty.salesByRegion(NOV_1, NOV_30))).isNotNull();
  }

  @Test
  void zeroIsDetectedOnlyWithoutOrders() {
    ReportService empty =
        ReportServiceForTests.at("2026-11-20T09:15:42Z", new FakeSalesReportRepository());

    assertThat(SalesCharts.allZero(SalesCharts.monthData(empty.salesByMonth("GEO", 2026))))
        .isTrue();
    assertThat(SalesCharts.allZero(SalesCharts.monthData(service.salesByMonth("UZB", 2026))))
        .isFalse();
  }

  @Test
  void thePdfHasBothChartsAsImages() throws Exception {
    byte[] pdf =
        new SalesPdfRenderer()
            .render(service.salesByRegion(NOV_1, NOV_30), service.salesByMonth("UZB", 2026));

    assertThat(images(pdf)).isEqualTo(2);
  }

  private static int images(byte[] pdf) throws Exception {
    PdfReader reader = new PdfReader(pdf);
    try {
      int count = 0;
      for (int i = 1; i < reader.getXrefSize(); i++) {
        PdfObject object = reader.getPdfObject(i);
        if (object instanceof PdfStream stream
            && PdfName.IMAGE.equals(stream.get(PdfName.SUBTYPE))) {
          count++;
        }
      }
      return count;
    } finally {
      reader.close();
    }
  }
}
