package co.za.hlaluko.dynamics.poultry.pal.utils;

import com.openhtmltopdf.pdfboxout.PdfRendererBuilder;
import java.io.ByteArrayOutputStream;
import java.util.Map;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class MoneyFormatTest {
  @Test
  void usesSelectedSymbolForEverySetting() {
    Map.of("ZAR", "R", "BWP", "P", "KES", "KSh", "NGN", "₦", "TZS", "TSh",
        "UGX", "USh", "USD", "$", "EUR", "€", "GBP", "£").forEach((code, symbol) -> {
          assertEquals(symbol + "100.00", MoneyFormat.format(100.0, code));
          assertEquals("-" + symbol + "1,234.50", MoneyFormat.format(-1234.5, code));
    });
    assertEquals("R3.00", MoneyFormat.format(3.0, null));
    assertEquals("R3.00", MoneyFormat.format(3.0, " R "));
    assertEquals("KSh3.00", MoneyFormat.format(3.0, "KSh"));
    assertEquals("CAD 3.00", MoneyFormat.format(3.0, "CAD"));
  }

  @Test
  void pdfFontCanRenderAllNonAsciiCurrencySymbols() throws Exception {
    try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
      PdfRendererBuilder builder = new PdfRendererBuilder();
      builder.useFastMode();
      builder.useFont(() -> getClass().getResourceAsStream("/fonts/DejaVuSans-Money.ttf"), "PoultryMoney");
      builder.withHtmlContent("<html><body><p style='font-family:PoultryMoney'>₦100.00 €100.00 £100.00</p></body></html>", null);
      builder.toStream(out);
      builder.run();
      try (PDDocument pdf = PDDocument.load(out.toByteArray())) {
        String text = new PDFTextStripper().getText(pdf);
        assertTrue(text.contains("₦100.00"), text);
        assertTrue(text.contains("€100.00"), text);
        assertTrue(text.contains("£100.00"), text);
      }
    }
  }
}
