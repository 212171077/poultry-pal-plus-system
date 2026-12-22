package co.za.hlaluko.dynamics.poultry.pal.service;

import co.za.hlaluko.dynamics.poultry.pal.model.dto.Coop;
import co.za.hlaluko.dynamics.poultry.pal.model.dto.CoopType;
import co.za.hlaluko.dynamics.poultry.pal.model.dto.PaymentStatus;
import co.za.hlaluko.dynamics.poultry.pal.model.dto.Sale;
import co.za.hlaluko.dynamics.poultry.pal.model.dto.WeeklyCoopTotals;
import co.za.hlaluko.dynamics.poultry.pal.model.entity.CoopArchive;
import co.za.hlaluko.dynamics.poultry.pal.model.entity.Farm;
import co.za.hlaluko.dynamics.poultry.pal.utils.EggSalePackaging;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class WeeklyReportCalculator {
  static final ZoneId FARM_ZONE = ZoneId.of("Africa/Johannesburg");
  private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2);

  private WeeklyReportCalculator() {}

  /** Live records take precedence; archives are newest first. A sale id can only count once. */
  static List<WeeklyCoopTotals> calculate(
      Farm farm, List<CoopArchive> archives, LocalDate monday) {
    Instant from = monday.atStartOfDay(FARM_ZONE).toInstant();
    Instant until = monday.plusDays(7).atStartOfDay(FARM_ZONE).toInstant();
    Map<CoopKey, Totals> totals = new LinkedHashMap<>();
    Set<String> seen = new HashSet<>();

    for (Coop coop : safe(farm.getCoops())) {
      if (coop != null) {
        boolean existed = coop.getCreatedDate() == null || coop.getCreatedDate().toInstant().isBefore(until);
        addCoop(coop, existed, from, until, totals, seen);
      }
    }
    for (CoopArchive archive : safe(archives)) {
      if (archive != null && archive.getCoop() != null) {
        addCoop(archive.getCoop(), false, from, until, totals, seen);
      }
    }
    return totals.values().stream()
        .map(Totals::snapshot)
        .sorted(Comparator.comparing(WeeklyCoopTotals::coopName)
            .thenComparing(WeeklyCoopTotals::coopType)
            .thenComparing(WeeklyCoopTotals::coopId))
        .toList();
  }

  private static void addCoop(Coop coop, boolean includeEmpty, Instant from, Instant until,
      Map<CoopKey, Totals> totals, Set<String> seen) {
    if (coop.getId() == null || coop.getCoopType() == null) return;
    CoopKey key = new CoopKey(coop.getId(), coop.getCoopType());
    if (includeEmpty) totals.computeIfAbsent(key, ignored -> new Totals(coop));
    for (Sale sale : safe(coop.getSales())) {
      if (sale == null || (sale.getId() != null && !seen.add(sale.getId()))) continue;
      if (sale.getSaleDate() == null) continue;
      Instant at = sale.getSaleDate().toInstant();
      if (at.isBefore(from) || !at.isBefore(until)) continue;
      totals.computeIfAbsent(key, ignored -> new Totals(coop)).add(sale);
    }
  }

  private static long eggsSold(Sale sale) {
    if (sale.getTotalEggsSold() != null) return Math.max(0, sale.getTotalEggsSold());
    if (sale.getEggPackaging() != null && sale.getQuantitySold() != null) {
      try {
        return (long) Math.max(0, sale.getQuantitySold())
            * EggSalePackaging.fromCode(sale.getEggPackaging()).getEggsPerUnit();
      } catch (IllegalArgumentException ignored) {
        // Older records may use dozens rather than a recognised packaging code.
      }
    }
    return sale.getNumberOfDozensSold() == null ? 0 : (long) Math.max(0, sale.getNumberOfDozensSold()) * 12;
  }

  private static <T> List<T> safe(List<T> items) {
    return items == null ? List.of() : items;
  }

  private record CoopKey(String id, CoopType type) {}

  private static final class Totals {
    private final Coop coop;
    private BigDecimal sales = ZERO;
    private BigDecimal paid = ZERO;
    private BigDecimal pending = ZERO;
    private BigDecimal unknown = ZERO;
    private long eggs;
    private long chickens;

    Totals(Coop coop) {
      this.coop = coop;
    }

    void add(Sale sale) {
      Double amount = sale.getTotalSaleAmount();
      BigDecimal value = amount == null || !Double.isFinite(amount) ? ZERO
          : BigDecimal.valueOf(amount).setScale(2, RoundingMode.HALF_UP);
      sales = sales.add(value);
      if (sale.getPaymentStatus() == PaymentStatus.PAID) paid = paid.add(value);
      else if (sale.getPaymentStatus() == PaymentStatus.PENDING) pending = pending.add(value);
      else unknown = unknown.add(value);
      if (coop.getCoopType() == CoopType.LAYERS) eggs += eggsSold(sale);
      else if (sale.getNumberOfChickensSold() != null) chickens += Math.max(0, sale.getNumberOfChickensSold());
    }

    WeeklyCoopTotals snapshot() {
      return new WeeklyCoopTotals(coop.getId(),
          coop.getCoopName() == null ? "Unnamed coop" : coop.getCoopName(), coop.getCoopType(),
          sales, paid, pending, unknown, eggs, chickens);
    }
  }
}
