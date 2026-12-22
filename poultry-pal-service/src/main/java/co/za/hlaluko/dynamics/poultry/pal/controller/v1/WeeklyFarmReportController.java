package co.za.hlaluko.dynamics.poultry.pal.controller.v1;

import co.za.hlaluko.dynamics.poultry.pal.model.payload.response.ApiResponse;
import co.za.hlaluko.dynamics.poultry.pal.model.payload.response.WeeklyReportResponse;
import co.za.hlaluko.dynamics.poultry.pal.security.SecurityUtils;
import co.za.hlaluko.dynamics.poultry.pal.service.WeeklyFarmReportService;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.time.LocalDate;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Validated
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/farm/weekly-reports")
public class WeeklyFarmReportController {
  private final WeeklyFarmReportService reports;

  @GetMapping
  public ResponseEntity<ApiResponse<WeeklyReportResponse.History>> history(
      @RequestParam(defaultValue = "0") @Min(0) int page,
      @RequestParam(defaultValue = "26") @Min(1) @Max(52) int size) {
    return ResponseEntity.ok(ApiResponse.ok("Weekly reports retrieved",
        reports.history(SecurityUtils.getCurrentUser(), page, size)));
  }

  @GetMapping("/{weekStart}")
  public ResponseEntity<ApiResponse<WeeklyReportResponse>> detail(
      @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate weekStart) {
    return ResponseEntity.ok(ApiResponse.ok("Weekly report retrieved",
        reports.detail(SecurityUtils.getCurrentUser(), weekStart)));
  }

  @PostMapping("/{weekStart}/refresh")
  public ResponseEntity<ApiResponse<WeeklyReportResponse>> refresh(
      @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate weekStart) {
    return ResponseEntity.ok(ApiResponse.ok("Weekly report refreshed",
        reports.refresh(SecurityUtils.getCurrentUser(), weekStart)));
  }
}
