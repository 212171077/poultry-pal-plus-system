package co.za.hlaluko.dynamics.poultry.pal.utils;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class EggBoxSizesTest {
  @Test
  void countsIndividualEggsOneToOne() {
    assertEquals(1, EggBoxSizes.eggsPerBox("Loose eggs"));
    assertEquals(7, EggBoxSizes.eggsPerBox(" LOOSE EGGS ") * 7);
    assertTrue(EggBoxSizes.isLooseEggs(" loose EGGS "));
    assertFalse(EggBoxSizes.isLooseEggs("30 Eggs Box"));
    assertFalse(EggBoxSizes.isLooseEggs(null));
  }

  @Test
  void existingBoxSizesStillWork() {
    assertEquals(6, EggBoxSizes.eggsPerBox("6 eggs box"));
    assertEquals(12, EggBoxSizes.eggsPerBox("12 Eggs Box"));
    assertEquals(18, EggBoxSizes.eggsPerBox("18 Eggs Box"));
    assertEquals(120, EggBoxSizes.eggsPerBox("30 Eggs Box") * 4);
    assertEquals(60, EggBoxSizes.eggsPerBox("60 Eggs Box"));
    assertThrows(IllegalArgumentException.class, () -> EggBoxSizes.eggsPerBox("Unknown box"));
  }
}
