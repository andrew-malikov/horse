Feature: Bot actions

  Scenario: Selecting a bot menu option
    Given the app is open
    When I open the thread "Anyone looked at why"
    And I select "Mac" from the bot menu "Build target"
    Then I see the message "Queued for darwin"

  Scenario: Correcting a bot dialog after validation
    Given the app is open
    When I open the thread "Anyone looked at why"
    And I draft the reply "Keep these notes"
    And the bot asks for a group
    Then I can correct the group and submit the search
    And the reply draft contains "Keep these notes"

  Scenario: Dismissing a bot prompt returns to the unsent reply
    Given the app is open
    When I open the thread "Anyone looked at why"
    And I draft the reply "Not for the bot"
    And the bot asks for a group
    And I dismiss the bot prompt
    Then the reply draft contains "Not for the bot"

  Scenario: Running a bot button
    Given the app is open
    When I open the thread "Anyone looked at why"
    And I click "🔄 Retry build"
    Then I see the message "Build queued"
