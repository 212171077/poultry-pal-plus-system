package co.za.hlaluko.dynamics.poultry.pal.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import co.za.hlaluko.dynamics.poultry.pal.exception.ApiException;
import co.za.hlaluko.dynamics.poultry.pal.model.dto.*;
import co.za.hlaluko.dynamics.poultry.pal.model.entity.CoopArchive;
import co.za.hlaluko.dynamics.poultry.pal.model.entity.Farm;
import co.za.hlaluko.dynamics.poultry.pal.model.entity.WeeklyFarmReport;
import co.za.hlaluko.dynamics.poultry.pal.repository.CoopArchiveRepository;
import co.za.hlaluko.dynamics.poultry.pal.repository.FarmRepository;
import co.za.hlaluko.dynamics.poultry.pal.repository.WeeklyFarmReportRepository;
import co.za.hlaluko.dynamics.poultry.pal.security.services.UserDetailsImpl;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;

class WeeklyFarmReportServiceTest {
  private static final LocalDate WEEK = LocalDate.of(2026, 12, 14);
  private static final Instant SUNDAY = Instant.parse("2026-12-20T16:00:00Z");

  private static Sale sale(String id, String date, double amount, PaymentStatus status) {
    return Sale.builder().id(id).saleDate(Date.from(Instant.parse(date)))
        .totalSaleAmount(amount).paymentStatus(status).build();
  }

  private static Coop coop(String id, CoopType type, List<String> assignments, Sale... sales) {
    return Coop.builder().id(id).coopName(id).coopType(type).responsibleUserIds(assignments)
        .sales(List.of(sales)).build();
  }

  private static Farm farm(Coop... coops) {
    return Farm.builder().id("farm-1").farmName("Sunrise Poultry").coops(List.of(coops)).build();
  }

  @Test
  void calculatesBusinessWeekPackagingLegacyDozensAndArchivedSalesWithoutDuplicates() {
    // Monday midnight in Johannesburg is Sunday 22:00 UTC.
    Sale tray = sale("tray", "2026-12-13T22:00:00Z", 100.0, PaymentStatus.PAID);
    tray.setEggPackaging("TRAY_30");
    tray.setQuantitySold(2);
    Sale legacy = sale("legacy", "2026-12-20T21:59:59Z", 45.50, PaymentStatus.PENDING);
    legacy.setNumberOfDozensSold(3);
    Sale before = sale("before", "2026-12-13T21:59:59Z", 999, PaymentStatus.PAID);
    Sale after = sale("after", "2026-12-20T22:00:00Z", 999, PaymentStatus.PAID);
    Sale chicken = sale("chicken", "2026-12-17T10:00:00Z", 300.0, PaymentStatus.PAID);
    chicken.setNumberOfChickensSold(5);
    Sale unknown = sale("unknown", "2026-12-17T10:00:00Z", 10.0, null);
    unknown.setTotalEggsSold(1);
    Farm farm = farm(coop("Layer A", CoopType.LAYERS, List.of("worker"), tray, before, after, unknown),
        coop("Broiler A", CoopType.BROILER, List.of(), chicken),
        coop("Empty coop", CoopType.BROILER, List.of()));
    CoopArchive archive = CoopArchive.builder().farmId(farm.getId())
        .coop(coop("Layer A", CoopType.LAYERS, List.of("worker"), tray, legacy)).build();

    List<WeeklyCoopTotals> totals = WeeklyReportCalculator.calculate(farm, List.of(archive), WEEK);
    WeeklyCoopTotals layer = totals.stream().filter(t -> t.coopId().equals("Layer A")).findFirst().orElseThrow();
    assertEquals(new BigDecimal("155.50"), layer.totalSales());
    assertEquals(new BigDecimal("100.00"), layer.paidSales());
    assertEquals(new BigDecimal("45.50"), layer.pendingPayments());
    assertEquals(new BigDecimal("10.00"), layer.unknownPayments());
    assertEquals(97, layer.eggsSold());
    assertEquals(0, layer.chickensSold());
    WeeklyCoopTotals broiler = totals.stream().filter(t -> t.coopId().equals("Broiler A")).findFirst().orElseThrow();
    assertEquals(5, broiler.chickensSold());
    assertEquals(0, broiler.eggsSold());
    assertEquals(new BigDecimal("0.00"), totals.stream()
        .filter(t -> t.coopId().equals("Empty coop")).findFirst().orElseThrow().totalSales());
  }

  @Test
  void workersAndManagersSeeOnlyCurrentAssignmentsOwnerSeesAllIncludingArchives() {
    Farm farm = farm(coop("Layer A", CoopType.LAYERS, List.of("worker")),
        coop("Broiler A", CoopType.BROILER, List.of("manager")));
    var totals = WeeklyReportCalculator.calculate(farm, List.of(), WEEK);
    var snapshot = new WeeklyFarmReport.Snapshot(1, SUNDAY, true, false, totals);
    var report = new WeeklyFarmReport("farm-1:2026-12-14", "farm-1", WEEK.toString(),
        farm.getFarmName(), snapshot, List.of(), 0L);
    assertEquals(List.of("Layer A"), WeeklyFarmReportService.visible(report, farm, user("worker", false))
        .coops().stream().map(WeeklyCoopTotals::coopId).toList());
    assertEquals(List.of("Broiler A"), WeeklyFarmReportService.visible(report, farm, user("manager", false))
        .coops().stream().map(WeeklyCoopTotals::coopId).toList());
    assertTrue(WeeklyFarmReportService.visible(report, farm, user("unassigned", false)).coops().isEmpty());
    assertEquals(2, WeeklyFarmReportService.visible(report, farm, user("owner", true)).coops().size());
  }

  @Test
  void repeatGenerationIsIdempotentAndMondayClosurePreservesSundayRevision() {
    FarmRepository farms = mock(FarmRepository.class);
    CoopArchiveRepository archives = mock(CoopArchiveRepository.class);
    WeeklyFarmReportRepository reports = mock(WeeklyFarmReportRepository.class);
    Farm farm = farm(coop("Layer A", CoopType.LAYERS, List.of("worker")));
    when(farms.findById("farm-1")).thenReturn(Optional.of(farm));
    when(archives.findByFarmIdOrderByCreatedDateDesc("farm-1")).thenReturn(List.of());
    AtomicReference<WeeklyFarmReport> saved = new AtomicReference<>();
    when(reports.findById(anyString())).thenAnswer(i -> Optional.ofNullable(saved.get()));
    when(reports.save(any(WeeklyFarmReport.class))).thenAnswer(i -> {
      WeeklyFarmReport report = i.getArgument(0);
      saved.set(report);
      return report;
    });
    WeeklyFarmReportService service = new WeeklyFarmReportService(farms, archives, reports);
    var first = service.generate(farm, WEEK, SUNDAY);
    assertTrue(first.latest().provisional());
    assertEquals(1, first.latest().revision());
    assertSame(first, service.generate(farm, WEEK, SUNDAY.plusSeconds(60)));
    var closed = service.generate(farm, WEEK, Instant.parse("2026-12-20T22:05:00Z"));
    assertFalse(closed.latest().provisional());
    assertEquals(2, closed.latest().revision());
    assertEquals(List.of(first.latest()), closed.previous());
    verify(reports, times(2)).save(any(WeeklyFarmReport.class));
    assertThrows(ApiException.class, () -> service.refresh(user("unassigned", false), WEEK));
  }

  private static UserDetailsImpl user(String id, boolean owner) {
    return UserDetailsImpl.builder().id(id).farmId("farm-1").isFarmOwner(owner)
        .email(id + "@example.com").authorities(List.of()).build();
  }
}
