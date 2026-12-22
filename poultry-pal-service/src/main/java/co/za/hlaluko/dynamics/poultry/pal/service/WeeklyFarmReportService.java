package co.za.hlaluko.dynamics.poultry.pal.service;

import co.za.hlaluko.dynamics.poultry.pal.exception.ApiException;
import co.za.hlaluko.dynamics.poultry.pal.model.dto.Coop;
import co.za.hlaluko.dynamics.poultry.pal.model.dto.WeeklyCoopTotals;
import co.za.hlaluko.dynamics.poultry.pal.model.entity.Farm;
import co.za.hlaluko.dynamics.poultry.pal.model.entity.WeeklyFarmReport;
import co.za.hlaluko.dynamics.poultry.pal.model.entity.WeeklyFarmReport.Snapshot;
import co.za.hlaluko.dynamics.poultry.pal.model.payload.response.WeeklyReportResponse;
import co.za.hlaluko.dynamics.poultry.pal.repository.CoopArchiveRepository;
import co.za.hlaluko.dynamics.poultry.pal.repository.FarmRepository;
import co.za.hlaluko.dynamics.poultry.pal.repository.WeeklyFarmReportRepository;
import co.za.hlaluko.dynamics.poultry.pal.security.services.UserDetailsImpl;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Slice;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Slf4j
@Service
@RequiredArgsConstructor
public class WeeklyFarmReportService {
  private final FarmRepository farms;
  private final CoopArchiveRepository archives;
  private final WeeklyFarmReportRepository reports;

  public WeeklyReportResponse.History history(UserDetailsImpl user, int page, int size) {
    Farm farm = callerFarm(user);
    Slice<WeeklyFarmReport> history = reports.findByFarmIdOrderByWeekStartDesc(
        farm.getId(), PageRequest.of(page, size));
    return new WeeklyReportResponse.History(
        history.stream().map(report -> visible(report, farm, user)).toList(), history.hasNext());
  }

  public WeeklyReportResponse detail(UserDetailsImpl user, LocalDate week) {
    Farm farm = callerFarm(user);
    validateWeek(week, Instant.now());
    return visible(reports.findById(id(farm, week))
        .orElseThrow(() -> ApiException.notFound("Weekly report not found")), farm, user);
  }

  /** Workers may refresh a shared snapshot, but only ever receive their assigned coop rows. */
  public WeeklyReportResponse refresh(UserDetailsImpl user, LocalDate week) {
    Farm farm = callerFarm(user);
    if (!user.isFarmOwner() && assignedCoops(farm, user).isEmpty()) {
      throw ApiException.forbidden("You are not assigned to any coops");
    }
    Instant now = Instant.now();
    validateWeek(week, now);
    return visible(generate(farm, week, now), farm, user);
  }

  @Scheduled(cron = "0 0 18 * * SUN", zone = "Africa/Johannesburg")
  public void generateSundayReports() {
    Instant now = Instant.now();
    generateForAll(monday(now), now, false);
  }

  /** Close the prior week at 00:05 Monday; recover a missed run on subsequent days. */
  @Scheduled(cron = "0 5 0 * * *", zone = "Africa/Johannesburg")
  public void closeOrRecoverReports() {
    Instant now = Instant.now();
    generateForAll(monday(now).minusWeeks(1), now, true);
  }

  private void generateForAll(LocalDate week, Instant now, boolean missingOrProvisionalOnly) {
    for (Farm farm : farms.findAll()) {
      try {
        if (missingOrProvisionalOnly && reports.findById(id(farm, week))
            .filter(report -> !report.latest().provisional()).isPresent()) continue;
        generate(farm, week, now);
      } catch (RuntimeException e) {
        log.error("Could not generate weekly report for farm {} and week {}", farm.getId(), week, e);
      }
    }
  }

  WeeklyFarmReport generate(Farm farm, LocalDate week, Instant now) {
    String id = id(farm, week);
    for (int attempt = 0; attempt < 3; attempt++) {
      WeeklyFarmReport prior = reports.findById(id).orElse(null);
      // Reload after a competing writer to avoid overwriting a more recent farm snapshot.
      Farm current = farms.findById(farm.getId()).orElseThrow(() -> ApiException.notFound("Farm not found"));
      List<WeeklyCoopTotals> totals = WeeklyReportCalculator.calculate(current,
          archives.findByFarmIdOrderByCreatedDateDesc(farm.getId()), week);
      boolean provisional = now.isBefore(week.plusWeeks(1)
          .atStartOfDay(WeeklyReportCalculator.FARM_ZONE).toInstant());
      boolean reconstructed = prior == null ? week.isBefore(monday(now)) : prior.latest().reconstructed();
      // The Monday close is the normal scheduled snapshot, not a backfill.
      if (prior == null && week.equals(monday(now).minusWeeks(1))
          && now.atZone(WeeklyReportCalculator.FARM_ZONE).getDayOfWeek() == DayOfWeek.MONDAY) {
        reconstructed = false;
      }
      if (prior != null && prior.latest().generatedAt().isAfter(now)) return prior;
      if (prior != null && prior.latest().coops().equals(totals)
          && prior.latest().provisional() == provisional
          && prior.farmName().equals(current.getFarmName())) return prior;
      List<Snapshot> previous = new ArrayList<>();
      if (prior != null) {
        previous.addAll(prior.previous() == null ? List.of() : prior.previous());
        previous.add(prior.latest());
      }
      Snapshot next = new Snapshot(prior == null ? 1 : prior.latest().revision() + 1, now,
          provisional, reconstructed, totals);
      try {
        return reports.save(new WeeklyFarmReport(id, farm.getId(), week.toString(),
            current.getFarmName(), next, List.copyOf(previous), prior == null ? null : prior.version()));
      } catch (DuplicateKeyException | OptimisticLockingFailureException e) {
        if (attempt == 2) throw ApiException.conflict("Report was updated; please refresh again");
      }
    }
    throw new IllegalStateException("Unreachable report generation");
  }

  private Farm callerFarm(UserDetailsImpl user) {
    if (user == null) throw ApiException.unauthorized("Authentication required");
    if (user.getFarmId() == null || user.getFarmId().isBlank()) {
      throw ApiException.forbidden("User is not linked to a farm");
    }
    return farms.findById(user.getFarmId()).orElseThrow(() -> ApiException.notFound("Farm not found"));
  }

  private static Set<String> assignedCoops(Farm farm, UserDetailsImpl user) {
    return (farm.getCoops() == null ? List.<Coop>of() : farm.getCoops()).stream()
        .filter(coop -> coop != null && coop.getResponsibleUserIds() != null
            && coop.getResponsibleUserIds().contains(user.getId()))
        .map(Coop::getId).collect(Collectors.toSet());
  }

  static WeeklyReportResponse visible(WeeklyFarmReport report, Farm farm, UserDetailsImpl user) {
    Set<String> assigned = user.isFarmOwner() ? Set.of() : assignedCoops(farm, user);
    Snapshot latest = report.latest();
    return new WeeklyReportResponse(report.weekStart(), LocalDate.parse(report.weekStart()).plusDays(6).toString(),
        report.farmName(), latest.generatedAt(), latest.revision(), latest.provisional(),
        latest.reconstructed(), latest.coops().stream()
            .filter(row -> user.isFarmOwner() || assigned.contains(row.coopId())).toList());
  }

  static LocalDate monday(Instant now) {
    return now.atZone(WeeklyReportCalculator.FARM_ZONE).toLocalDate()
        .with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
  }

  private static void validateWeek(LocalDate week, Instant now) {
    if (week == null || week.getDayOfWeek() != DayOfWeek.MONDAY || week.isAfter(monday(now))) {
      throw ApiException.badRequest("Choose a Monday on or before the current week");
    }
  }

  private static String id(Farm farm, LocalDate week) {
    return farm.getId() + ":" + week;
  }
}
