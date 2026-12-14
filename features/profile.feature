Feature: My profile from the titlebar

  Scenario: The menu shows who I am and what I am up to
    Given the app is open
    When I open my profile
    Then my profile shows "Me Myself"
    And my profile shows "On holiday"
    And my status is "Online"

  Scenario: Setting myself away
    Given the app is open
    When I open my profile
    And I choose "Away" in my profile
    And I open my profile
    Then my status is "Away"

  Scenario: Clearing my custom status
    Given the app is open
    When I clear my custom status
    And I open my profile
    Then my profile does not show "On holiday"

  Scenario: Logging out asks to connect again
    Given the app is open
    When I open my profile
    And I choose "Log Out" in my profile
    And I click "Open Settings"
    Then I see the settings "Mattermost"

  Scenario: Logging back in to the saved server
    Given the app is open
    When I open my profile
    And I choose "Log Out" in my profile
    And I click "Log In"
    And I open my profile
    Then my profile shows "Me Myself"

  Scenario: Keyboard access to custom status
    Given the app is open
    When I open my custom status with the keyboard
    And I press Escape
    Then focus returns to "Edit custom status"

  Scenario: Setting and editing a custom status leaves availability alone
    Given the app is open
    When I clear my custom status
    And I click "Set custom status"
    And I save "Writing" with the "pencil2" emoji for one hour
    And I open my profile
    Then my profile shows "Writing"
    And my profile shows "Until"
    When I press Escape
    And I click "Edit custom status"
    And I change my status message from "Writing" to "Reviewing"
    And I open my profile
    Then my profile shows "Reviewing"
    And my profile shows "Until"
    And my status is "Online"

  Scenario: Dismissing the status editor keeps my existing status
    Given the app is open
    When I click "Edit custom status"
    And I press Escape
    And I open my profile
    Then my profile shows "On holiday"
    And my status is "Online"

  Scenario: Reusing a saved custom status
    Given the app is open
    When I clear my custom status
    And I click "Set custom status"
    And I add a one-hour "Lunch" preset
    And I press Escape
    Then focus returns to "Set custom status"
    When I click "Set custom status"
    And I use the "Lunch" preset at noon
    And I open my profile
    Then my profile shows "Lunch"
    And my custom status expires at one in the afternoon
    When I press Escape
    And I click "Edit custom status"
    And I remove the "Lunch" preset
    And I press Escape
    And I open my profile
    Then my profile shows "Lunch"

  Scenario: Change my status directly from the titlebar
    Given the app is open
    When I click "Edit custom status"
    And I click "Clear status"
    And I click "Set custom status"
    And I change my status message from "" to "In a meeting"
    And I click "Edit custom status"
    Then the status editor shows "In a meeting"
