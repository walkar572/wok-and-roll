package com.wokandroll.back.report.pdf;

import com.lowagie.text.Document;
import com.lowagie.text.DocumentException;
import com.lowagie.text.Element;
import com.lowagie.text.Font;
import com.lowagie.text.FontFactory;
import com.lowagie.text.Image;
import com.lowagie.text.PageSize;
import com.lowagie.text.Paragraph;
import com.lowagie.text.Phrase;
import com.lowagie.text.pdf.BaseFont;
import com.lowagie.text.pdf.PdfContentByte;
import com.lowagie.text.pdf.PdfPCell;
import com.lowagie.text.pdf.PdfPTable;
import com.lowagie.text.pdf.PdfPageEventHelper;
import com.lowagie.text.pdf.PdfTemplate;
import com.lowagie.text.pdf.PdfWriter;
import com.wokandroll.back.report.dto.MonthSales;
import com.wokandroll.back.report.dto.RegionSales;
import com.wokandroll.back.report.dto.SalesByMonthResponse;
import com.wokandroll.back.report.dto.SalesByRegionResponse;
import com.wokandroll.back.report.dto.SalesTotals;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.util.Locale;
import org.springframework.stereotype.Component;

/**
 * Draws the sales report PDF (api-contract.md section 3.18, #155 part 1): A4 portrait, a header
 * with the filters and the UTC time, the region table and the month table, "Page x of y" in the
 * footer. Part 2 (#173) adds the two bar charts from {@link SalesCharts}. It only prints what
 * ReportService gives, so PDF = web = CSV.
 */
@Component
public class SalesPdfRenderer {

  static final String TITLE = "Wok & Roll \u00b7 Sales report";
  static final String REGION_FILTER = "Sales by region: ";
  static final String MONTH_FILTER = "Sales by month: ";
  static final String REGION_CHART = "Orders per country";
  static final String MONTH_CHART = "Total per month, ";

  private static final DateTimeFormatter GENERATED =
      DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(ZoneOffset.UTC);

  private static final Font TITLE_FONT = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 16);
  private static final Font H2 = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 12);
  private static final Font TEXT = FontFactory.getFont(FontFactory.HELVETICA, 9);
  private static final Font HEAD = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8);
  private static final Font CELL = FontFactory.getFont(FontFactory.HELVETICA, 8);
  private static final Color HEAD_BG = new Color(235, 235, 235);

  private static final String[] MONEY_HEADERS = {
    "Orders", "Subtotal", "VAT", "Discount", "Delivery fee", "Total", "Average check"
  };

  public byte[] render(SalesByRegionResponse regions, SalesByMonthResponse months) {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    Document document = new Document(PageSize.A4, 36, 36, 40, 50);
    try {
      PdfWriter writer = PdfWriter.getInstance(document, out);
      writer.setPageEvent(new PageNumbers());
      // Keep every image where it is added, so a table is never printed before its chart.
      writer.setStrictImageSequence(true);
      document.addTitle(TITLE);
      document.open();
      header(document, regions, months);
      regionSection(document, regions);
      monthSection(document, months);
      document.close();
    } catch (DocumentException | IOException e) {
      throw new IllegalStateException("Could not build the sales PDF", e);
    }
    return out.toByteArray();
  }

  private static void header(Document d, SalesByRegionResponse r, SalesByMonthResponse m) {
    d.add(new Paragraph(TITLE, TITLE_FONT));
    d.add(new Paragraph(REGION_FILTER + r.from() + " to " + r.to(), TEXT));
    d.add(new Paragraph(MONTH_FILTER + m.country() + " " + m.year(), TEXT));
    d.add(new Paragraph("Generated " + GENERATED.format(r.generatedAt()) + " UTC", TEXT));
  }

  private static void regionSection(Document d, SalesByRegionResponse r)
      throws IOException, DocumentException {
    d.add(section("1. Sales by region, " + r.from() + " to " + r.to()));
    d.add(
        new Paragraph(
            "Each country in its own currency, so there is no money total across countries. All"
                + " orders: "
                + r.totalOrders(),
            TEXT));
    d.add(chartBlock(REGION_CHART, SalesCharts.regionChart(r)));
    PdfPTable table = table("Country");
    for (RegionSales s : r.regions()) {
      table.addCell(cell(s.countryName() + " (" + s.currency() + ")", Element.ALIGN_LEFT));
      row(
          table,
          s.orders(),
          s.subtotal(),
          s.vat(),
          s.discount(),
          s.deliveryFee(),
          s.total(),
          s.averageCheck());
    }
    d.add(table);
  }

  private static void monthSection(Document d, SalesByMonthResponse m)
      throws IOException, DocumentException {
    d.add(
        section(
            "2. Sales by month, " + m.countryName() + " " + m.year() + " (" + m.currency() + ")"));
    SalesTotals t = m.totals();
    PdfPTable kpis = table("Year");
    kpis.addCell(cell(String.valueOf(m.year()), Element.ALIGN_LEFT));
    row(
        kpis,
        t.orders(),
        t.subtotal(),
        t.vat(),
        t.discount(),
        t.deliveryFee(),
        t.total(),
        t.averageCheck());
    d.add(kpis);
    d.add(chartBlock(MONTH_CHART + m.currency(), SalesCharts.monthChart(m)));
    PdfPTable table = table("Month");
    for (MonthSales s : m.months()) {
      table.addCell(cell(monthName(s.month()), Element.ALIGN_LEFT));
      row(
          table,
          s.orders(),
          s.subtotal(),
          s.vat(),
          s.discount(),
          s.deliveryFee(),
          s.total(),
          s.averageCheck());
    }
    d.add(table);
  }

  /**
   * A text title and its chart in one borderless table that is never split, so the title and the
   * chart stay on the same page. The chart is drawn at 2x size and scaled to the text width, so its
   * text stays sharp. The title is normal text, so the reader and the tests can find it.
   */
  private static PdfPTable chartBlock(String title, BufferedImage drawn)
      throws IOException, DocumentException {
    PdfPTable box = new PdfPTable(1);
    box.setWidthPercentage(100);
    box.setKeepTogether(true);
    box.setSpacingBefore(6);
    box.setSpacingAfter(8);
    PdfPCell head = new PdfPCell(new Phrase(title, HEAD));
    head.setBorder(PdfPCell.NO_BORDER);
    head.setPaddingBottom(4);
    box.addCell(head);
    PdfPCell chart = new PdfPCell(Image.getInstance(drawn, null), true);
    chart.setBorder(PdfPCell.NO_BORDER);
    box.addCell(chart);
    return box;
  }

  private static Paragraph section(String text) {
    Paragraph p = new Paragraph(text, H2);
    p.setSpacingBefore(14);
    p.setSpacingAfter(6);
    return p;
  }

  private static PdfPTable table(String firstHeader) {
    PdfPTable table = new PdfPTable(new float[] {2.2f, 1f, 1.5f, 1.3f, 1.3f, 1.3f, 1.5f, 1.4f});
    table.setWidthPercentage(100);
    table.setHeaderRows(1);
    head(table, firstHeader);
    for (String h : MONEY_HEADERS) {
      head(table, h);
    }
    return table;
  }

  private static void head(PdfPTable table, String text) {
    PdfPCell c = new PdfPCell(new Phrase(text, HEAD));
    c.setBackgroundColor(HEAD_BG);
    c.setHorizontalAlignment(Element.ALIGN_CENTER);
    c.setPadding(4);
    table.addCell(c);
  }

  private static void row(PdfPTable table, long orders, BigDecimal... money) {
    table.addCell(cell(String.valueOf(orders), Element.ALIGN_RIGHT));
    for (BigDecimal value : money) {
      table.addCell(cell(money(value), Element.ALIGN_RIGHT));
    }
  }

  private static PdfPCell cell(String text, int align) {
    PdfPCell c = new PdfPCell(new Phrase(text, CELL));
    c.setHorizontalAlignment(align);
    c.setPadding(4);
    return c;
  }

  /** Exactly 2 decimals, no grouping, the same digits as in the JSON. */
  static String money(BigDecimal value) {
    return value.setScale(2, RoundingMode.HALF_UP).toPlainString();
  }

  static String monthName(int month) {
    return java.time.Month.of(month).getDisplayName(TextStyle.FULL, Locale.ENGLISH);
  }

  /** "Page x of y": y is written into a template when the document is closed. */
  private static final class PageNumbers extends PdfPageEventHelper {

    private PdfTemplate total;
    private BaseFont font;

    @Override
    public void onOpenDocument(PdfWriter writer, Document document) {
      total = writer.getDirectContent().createTemplate(30, 12);
      try {
        font = BaseFont.createFont(BaseFont.HELVETICA, BaseFont.WINANSI, BaseFont.NOT_EMBEDDED);
      } catch (Exception e) {
        throw new IllegalStateException("Helvetica is missing", e);
      }
    }

    @Override
    public void onEndPage(PdfWriter writer, Document document) {
      PdfContentByte cb = writer.getDirectContent();
      String text = "Page " + writer.getPageNumber() + " of ";
      float x = (document.right() + document.left()) / 2 - 20;
      float y = document.bottom() - 25;
      cb.beginText();
      cb.setFontAndSize(font, 8);
      cb.setTextMatrix(x, y);
      cb.showText(text);
      cb.endText();
      cb.addTemplate(total, x + font.getWidthPoint(text, 8), y);
    }

    @Override
    public void onCloseDocument(PdfWriter writer, Document document) {
      total.beginText();
      total.setFontAndSize(font, 8);
      total.setTextMatrix(0, 0);
      total.showText(String.valueOf(writer.getPageNumber() - 1));
      total.endText();
    }
  }
}
