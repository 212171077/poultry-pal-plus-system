package co.za.hlaluko.dynamics.poultry.pal.repository;

import co.za.hlaluko.dynamics.poultry.pal.model.entity.WeeklyFarmReport;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Slice;
import org.springframework.data.mongodb.repository.MongoRepository;

public interface WeeklyFarmReportRepository extends MongoRepository<WeeklyFarmReport, String> {
  Slice<WeeklyFarmReport> findByFarmIdOrderByWeekStartDesc(String farmId, Pageable pageable);

  void deleteByFarmId(String farmId);
}
