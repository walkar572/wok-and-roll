package com.wokandroll.back.report.pdf;

import com.wokandroll.back.report.dto.MonthSales;
import com.wokandroll.back.report.dto.RegionSales;
import com.wokandroll.back.report.dto.SalesByMonthResponse;
import com.wokandroll.back.report.dto.SalesByRegionResponse;
import java.awt.Color;
import java.awt.Font;
import java.awt.image.BufferedImage;
import java.text.DecimalFormat;
import org.jfree.chart.ChartFactory;
import org.jfree.chart.JFreeChart;
import org.jfree.chart.axis.CategoryAxis;
import org.jfree.chart.axis.CategoryLabelPositions;
import org.jfree.chart.axis.NumberAxis;
import org.jfree.chart.plot.CategoryPlot;
import org.jfree.chart.plot.PlotOrientation;
import org.jfree.chart.renderer.category.BarRenderer;
import org.jfree.chart.renderer.category.StandardBarPainter;
import org.jfree.data.category.DefaultCategoryDataset;

/**
 * The two bar charts of the sales PDF (api-contract.md section 3.18, #173), drawn with JFreeChart
 * as images. They only use what ReportService gives, so the bars match the tables and the JSON:
 * orders per country in section 1, total per month in the country's currency in section 2.
 */
final class SalesCharts {

  /** Pixels, about 2x the text width of A4: the PDF scales it down, so text stays sharp. */
  static final int WIDTH = 1040;

  static final int HEIGHT = 380;

  static final String ORDERS = "Orders";

  private static final Color BAR = new Color(196, 74, 46);
  private static final Font LABEL = new Font(Font.SANS_SERIF, Font.PLAIN, 18);
  private static final Font TICK = new Font(Font.SANS_SERIF, Font.PLAIN, 16);

  private SalesCharts() {}

  /** Section 1: one bar per country with its number of orders (Decision Log, 5 Nov). */
  static DefaultCategoryDataset regionData(SalesByRegionResponse r) {
    DefaultCategoryDataset data = new DefaultCategoryDataset();
    for (RegionSales s : r.regions()) {
      data.addValue(s.orders(), ORDERS, s.countryName());
    }
    return data;
  }

  /** Section 2: one bar per month with the total in the country's currency. */
  static DefaultCategoryDataset monthData(SalesByMonthResponse m) {
    DefaultCategoryDataset data = new DefaultCategoryDataset();
    for (MonthSales s : m.months()) {
      data.addValue(s.total(), m.currency(), SalesPdfRenderer.monthName(s.month()).substring(0, 3));
    }
    return data;
  }

  static BufferedImage regionChart(SalesByRegionResponse r) {
    JFreeChart chart = bars(regionData(r), "Orders");
    ((NumberAxis) chart.getCategoryPlot().getRangeAxis())
        .setStandardTickUnits(NumberAxis.createIntegerTickUnits());
    // Long names ("United Kingdom", "United States") wrap to two lines instead of "Unit..." (#296)
    chart.getCategoryPlot().getDomainAxis().setMaximumCategoryLabelLines(2);
    return image(chart);
  }

  static BufferedImage monthChart(SalesByMonthResponse m) {
    JFreeChart chart = bars(monthData(m), "Total, " + m.currency());
    chart
        .getCategoryPlot()
        .getDomainAxis()
        .setCategoryLabelPositions(CategoryLabelPositions.STANDARD);
    return image(chart);
  }

  private static JFreeChart bars(DefaultCategoryDataset data, String valueLabel) {
    JFreeChart chart =
        ChartFactory.createBarChart(
            null, null, valueLabel, data, PlotOrientation.VERTICAL, false, false, false);
    chart.setBackgroundPaint(Color.WHITE);
    chart.setAntiAlias(true);
    CategoryPlot plot = chart.getCategoryPlot();
    plot.setBackgroundPaint(Color.WHITE);
    plot.setRangeGridlinePaint(new Color(210, 210, 210));
    plot.setOutlineVisible(false);
    BarRenderer renderer = (BarRenderer) plot.getRenderer();
    renderer.setBarPainter(new StandardBarPainter());
    renderer.setShadowVisible(false);
    renderer.setSeriesPaint(0, BAR);
    renderer.setMaximumBarWidth(0.12);
    CategoryAxis categories = plot.getDomainAxis();
    categories.setTickLabelFont(TICK);
    NumberAxis values = (NumberAxis) plot.getRangeAxis();
    values.setTickLabelFont(TICK);
    values.setLabelFont(LABEL);
    values.setAutoRangeIncludesZero(true);
    values.setNumberFormatOverride(new DecimalFormat("0.##"));
    if (allZero(data)) {
      // Without orders JFreeChart picks a tiny range around 0 (-5E-9 to 5E-9). Show 0 to 1.
      values.setRange(0, 1);
    }
    return chart;
  }

  static boolean allZero(DefaultCategoryDataset data) {
    for (int row = 0; row < data.getRowCount(); row++) {
      for (int col = 0; col < data.getColumnCount(); col++) {
        Number value = data.getValue(row, col);
        if (value != null && value.doubleValue() != 0) {
          return false;
        }
      }
    }
    return true;
  }

  /** RGB without alpha, so the PDF gets one image per chart and no soft mask. */
  private static BufferedImage image(JFreeChart chart) {
    return chart.createBufferedImage(WIDTH, HEIGHT, BufferedImage.TYPE_INT_RGB, null);
  }
}
