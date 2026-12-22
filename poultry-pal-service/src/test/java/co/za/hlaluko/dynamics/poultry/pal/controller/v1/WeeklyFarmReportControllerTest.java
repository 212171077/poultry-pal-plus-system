package co.za.hlaluko.dynamics.poultry.pal.controller.v1;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import co.za.hlaluko.dynamics.poultry.pal.model.dto.Coop;
import co.za.hlaluko.dynamics.poultry.pal.model.dto.CoopType;
import co.za.hlaluko.dynamics.poultry.pal.model.dto.WeeklyCoopTotals;
import co.za.hlaluko.dynamics.poultry.pal.model.entity.Farm;
import co.za.hlaluko.dynamics.poultry.pal.model.entity.WeeklyFarmReport;
import co.za.hlaluko.dynamics.poultry.pal.repository.CoopArchiveRepository;
import co.za.hlaluko.dynamics.poultry.pal.repository.FarmRepository;
import co.za.hlaluko.dynamics.poultry.pal.repository.WeeklyFarmReportRepository;
import co.za.hlaluko.dynamics.poultry.pal.security.services.UserDetailsImpl;
import co.za.hlaluko.dynamics.poultry.pal.service.WeeklyFarmReportService;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.DayOfWeek;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.SliceImpl;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class WeeklyFarmReportControllerTest {
  private final FarmRepository farms = mock(FarmRepository.class);
  private final CoopArchiveRepository archives = mock(CoopArchiveRepository.class);
  private final WeeklyFarmReportRepository reports = mock(WeeklyFarmReportRepository.class);
  private MockMvc mvc;
  private String week;
  private WeeklyFarmReport report;
  private static final String PATH = "/api/v1/farm/weekly-reports";

  @BeforeEach
  void setUp() {
    week = LocalDate.now(ZoneId.of("Africa/Johannesburg"))
        .with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).minusWeeks(1).toString();
    Farm farm = Farm.builder().id("farm-a").farmName("Farm A")
        .coops(List.of(
            Coop.builder().id("layer-a").coopName("Assigned layers").responsibleUserIds(List.of("worker")).build(),
            Coop.builder().id("broiler-b").coopName("Private broilers").responsibleUserIds(List.of()).build()))
        .build();
    var rows = List.of(
        new WeeklyCoopTotals("layer-a", "Assigned layers", CoopType.LAYERS,
            new BigDecimal("200.00"), new BigDecimal("150.00"), new BigDecimal("50.00"), BigDecimal.ZERO, 60, 0),
        new WeeklyCoopTotals("broiler-b", "Private broilers", CoopType.BROILER,
            new BigDecimal("1000.00"), new BigDecimal("1000.00"), BigDecimal.ZERO, BigDecimal.ZERO, 0, 10));
    report = new WeeklyFarmReport("farm-a:" + week, "farm-a", week, "Farm A",
        new WeeklyFarmReport.Snapshot(1, Instant.now(), false, false, rows), List.of(), 1L);
    when(farms.findById("farm-a")).thenReturn(Optional.of(farm));
    when(farms.findById("farm-b")).thenReturn(Optional.of(Farm.builder().id("farm-b").farmName("Farm B").build()));
    when(reports.findById("farm-a:" + week)).thenReturn(Optional.of(report));
    when(reports.findByFarmIdOrderByWeekStartDesc(eq("farm-a"), any())).thenReturn(new SliceImpl<>(List.of(report)));
    mvc = MockMvcBuilders.standaloneSetup(new WeeklyFarmReportController(
        new WeeklyFarmReportService(farms, archives, reports)))
        .setControllerAdvice(new V1ExceptionHandler()).build();
  }

  @AfterEach
  void clear() {
    SecurityContextHolder.clearContext();
  }

  @Test
  void historyAndDetailAreScopedByCurrentCoopAssignments() throws Exception {
    authenticate("worker", "farm-a", false);
    mvc.perform(get(PATH))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.reports[0].coops.length()").value(1))
        .andExpect(jsonPath("$.data.reports[0].coops[0].pendingPayments").value(50.0))
        .andExpect(jsonPath("$.data.reports[0].coops[0].coopId").value("layer-a"));
    mvc.perform(get(PATH + "/" + week))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.coops.length()").value(1));
    authenticate("owner", "farm-a", true);
    mvc.perform(get(PATH + "/" + week)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.coops.length()").value(2));
  }

  @Test
  void rejectsCrossFarmAndUnauthenticatedReadsAndUnassignedRefresh() throws Exception {
    mvc.perform(get(PATH)).andExpect(status().isUnauthorized());
    authenticate("other", "farm-b", true);
    mvc.perform(get(PATH + "/" + week)).andExpect(status().isNotFound());
    authenticate("unassigned", "farm-a", false);
    mvc.perform(post(PATH + "/" + week + "/refresh")).andExpect(status().isForbidden());
    authenticate("owner", "farm-a", true);
    mvc.perform(post(PATH + "/2026-12-15/refresh")).andExpect(status().isBadRequest());
  }

  private static void authenticate(String id, String farmId, boolean owner) {
    var user = UserDetailsImpl.builder().id(id).farmId(farmId).isFarmOwner(owner)
        .email(id + "@example.com").authorities(List.of()).build();
    SecurityContextHolder.getContext().setAuthentication(
        new UsernamePasswordAuthenticationToken(user, null, List.of()));
  }
}
