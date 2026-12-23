package co.za.hlaluko.dynamics.poultry.pal.model.payload.request.sync;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Date;
import lombok.Data;

@Data
public class EggPackagingPayload {
  @NotBlank
  @Size(max = 50)
  private String eggSize;

  /** One of the existing box sizes or "Loose eggs" (one egg per unit). */
  @NotBlank private String boxSize;

  /** Number of boxes, or individual eggs when boxSize is "Loose eggs". */
  @Min(1)
  private int numberOfBoxes;

  @Size(max = 500)
  private String additionalInfo;

  private Date createdDate;
}
