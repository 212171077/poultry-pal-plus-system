package co.za.hlaluko.dynamics.poultry.pal.model.dto;

import java.math.BigDecimal;

/** A reporting period's sales for one coop and poultry type (including archived batches). */
public record WeeklyCoopTotals(
    String coopId,
    String coopName,
    CoopType coopType,
    BigDecimal totalSales,
    BigDecimal paidSales,
    BigDecimal pendingPayments,
    BigDecimal unknownPayments,
    long eggsSold,
    long chickensSold) {}
