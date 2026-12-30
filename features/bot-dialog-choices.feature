Feature: Bot dialog choices

  Scenario: Correcting a destination keeps the other delivery options
    Given the app is open
    When I open the thread "Anyone looked at why"
    And the bot requests delivery options
    Then I can correct the destination without losing my selected formats

  Scenario: Completing a required reviewer search by keyboard
    Given the app is open
    When I open the thread "Anyone looked at why"
    And the bot requests a deployment review
    Then I can choose a missing reviewer without losing the deployment target
