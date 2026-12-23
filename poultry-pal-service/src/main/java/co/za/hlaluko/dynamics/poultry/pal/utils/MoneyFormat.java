package co.za.hlaluko.dynamics.poultry.pal.utils;

import java.util.Locale;
import java.util.Map;

/** The same display symbols as the web Settings. No monetary values are converted. */
public final class MoneyFormat {
  private static final String DEFAULT_CURRENCY = "ZAR";
  private static final Map<String, String> SYMBOLS = Map.of(
      "ZAR", "R", "BWP", "P", "KES", "KSh", "NGN", "₦",
      "TZS", "TSh", "UGX", "USh", "USD", "$", "EUR", "€", "GBP", "£");

  private MoneyFormat() {}

  public static String code(String currency) {
    String value = currency == null ? "" : currency.trim().toUpperCase(Locale.ROOT);
    return SYMBOLS.entrySet().stream()
        .filter(entry -> entry.getValue().toUpperCase(Locale.ROOT).equals(value))
        .map(Map.Entry::getKey)
        .findFirst()
        .orElseGet(() -> value.matches("[A-Z]{3}") ? value : DEFAULT_CURRENCY);
  }

  public static String format(Double amount, String currency) {
    if (amount == null) return "—";
    String code = code(currency);
    String prefix = SYMBOLS.getOrDefault(code, code + " ");
    return (amount < 0 ? "-" : "") + prefix + String.format(Locale.US, "%,.2f", Math.abs(amount));
  }
}
