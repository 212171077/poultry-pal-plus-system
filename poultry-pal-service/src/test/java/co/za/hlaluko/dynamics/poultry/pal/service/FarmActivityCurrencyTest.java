package co.za.hlaluko.dynamics.poultry.pal.service;

import co.za.hlaluko.dynamics.poultry.pal.mail.Email;
import co.za.hlaluko.dynamics.poultry.pal.mail.EmailSender;
import co.za.hlaluko.dynamics.poultry.pal.model.dto.Coop;
import co.za.hlaluko.dynamics.poultry.pal.model.dto.Expense;
import co.za.hlaluko.dynamics.poultry.pal.model.dto.Sale;
import co.za.hlaluko.dynamics.poultry.pal.model.entity.Farm;
import co.za.hlaluko.dynamics.poultry.pal.model.entity.User;
import co.za.hlaluko.dynamics.poultry.pal.model.entity.UserSettings;
import co.za.hlaluko.dynamics.poultry.pal.repository.FarmRepository;
import co.za.hlaluko.dynamics.poultry.pal.repository.UserRepository;
import co.za.hlaluko.dynamics.poultry.pal.repository.UserSettingsRepository;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class FarmActivityCurrencyTest {
  @Test
  void usesOwnersCurrencyInSummaryAndIndividualRecords() {
    var farms = mock(FarmRepository.class);
    var users = mock(UserRepository.class);
    var settings = mock(UserSettingsRepository.class);
    var emails = mock(EmailSender.class);
    Date now = new Date();
    var coop = Coop.builder().coopName("Layer House A")
        .sales(List.of(Sale.builder().createdDate(now).saleDate(now).totalSaleAmount(100.0).build()))
        .expenses(List.of(Expense.builder().createdDate(now).amount(30.0).build())).build();
    when(farms.findAll()).thenReturn(List.of(Farm.builder().id("farm").farmName("Test Farm").coops(List.of(coop)).build()));
    when(users.findByFarmIdAndFarmOwner("farm", true)).thenReturn(User.builder().id("owner").email("owner@example.com").build());
    when(settings.findByUserIdAndFarmId("owner", "farm")).thenReturn(Optional.of(
        UserSettings.builder().userId("owner").farmId("farm").currency("GBP").build()));

    new FarmActivitySummaryService(farms, emails, users, settings).sendDailyActivitySummaries();

    var captured = ArgumentCaptor.forClass(Email.class);
    verify(emails).saveEmail(captured.capture());
    String content = captured.getValue().getContent();
    assertTrue(content.contains("Sales: £100.00"));
    assertTrue(content.contains("Expenses: £30.00"));
    assertTrue(content.contains("<strong>Sale:</strong> Amount: £100.00"));
    assertTrue(content.contains("<strong>Expense:</strong> Amount: £30.00"));
  }
}
