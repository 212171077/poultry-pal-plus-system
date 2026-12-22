package co.za.hlaluko.dynamics.poultry.pal.model.payload.response;

import co.za.hlaluko.dynamics.poultry.pal.model.dto.WeeklyCoopTotals;
import java.time.Instant;
import java.util.List;

/** Only the coops the authenticated caller may view are included. */
public record WeeklyReportResponse(
    String weekStart,
    String weekEnd,
    String farmName,
    Instant generatedAt,
    int revision,
    boolean provisional,
    boolean reconstructed,
    List<WeeklyCoopTotals> coops) {

  public record History(List<WeeklyReportResponse> reports, boolean hasMore) {}
}
