package co.za.hlaluko.dynamics.poultry.pal.model.entity;

import co.za.hlaluko.dynamics.poultry.pal.model.dto.WeeklyCoopTotals;
import java.time.Instant;
import java.util.List;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.mapping.Document;

/** One farm/week document; retain previous revisions rather than silently rewriting snapshots. */
@Document(collection = "weekly_farm_reports")
@CompoundIndex(name = "farm_week", def = "{'farmId': 1, 'weekStart': -1}", unique = true)
public record WeeklyFarmReport(
    @Id String id,
    String farmId,
    String weekStart,
    String farmName,
    Snapshot latest,
    List<Snapshot> previous,
    @Version Long version) {

  public record Snapshot(
      int revision,
      Instant generatedAt,
      boolean provisional,
      boolean reconstructed,
      List<WeeklyCoopTotals> coops) {}
}
