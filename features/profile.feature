Feature: My profile from the titlebar

  Scenario: The menu shows my identity and availability
    Given the app is open
    When I open my profile
    Then my profile shows "Me Myself"
    And my profile does not show "On holiday"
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
    Then focus returns to "Set custom status"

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
    Then the status message has focus
    When I press Escape
    Then focus returns to "Edit custom status"

  Scenario: Editing from the profile menu moves focus to the status message
    Given the app is open
    When I open my profile
    And I choose "Edit custom status" in my profile
    Then the status message has focus
    And the status editor shows "On holiday"

  Scenario: Setting and editing a custom status leaves availability alone
    Given the app is open
    When I clear my custom status
    And I click "Set custom status"
    And I save "Writing" with the "pencil2" emoji for one hour
    And I click "Edit custom status"
    Then the status editor shows "Writing"
    When I change my status message from "Writing" to "Reviewing"
    And I click "Edit custom status"
    Then the status editor shows "Reviewing"
    When I press Escape
    And I open my profile
    Then my status is "Online"

  Scenario: Dismissing the status editor keeps my existing status
    Given the app is open
    When I click "Edit custom status"
    And I press Escape
    And I click "Edit custom status"
    Then the status editor shows "On holiday"

  Scenario: Reusing a saved custom status
    Given the app is open
    When I clear my custom status
    And I click "Set custom status"
    And I add a one-hour "Lunch" preset
    And I press Escape
    Then focus returns to "Set custom status"
    When I click "Set custom status"
    And I use the "Lunch" preset at noon
    And I click "Edit custom status"
    Then the status editor shows "Lunch"
    And my custom status expires at 13:00
    When I press Escape
    And I click "Edit custom status"
    And I remove the "Lunch" preset
    And I press Escape
    And I click "Edit custom status"
    Then the status editor shows "Lunch"

  Scenario: Change my status directly from the titlebar
    Given the app is open
    When I click "Edit custom status"
    And I click "Clear status"
    And I click "Set custom status"
    And I change my status message from "" to "In a meeting"
    And I click "Edit custom status"
    Then the status editor shows "In a meeting"

  Scenario: A saved lunch preset sets availability too
    Given the app is open
    When I clear my custom status
    And I click "Set custom status"
    And I select "Away" for custom status availability
    And I add a one-hour "Lunch" preset
    And I press Escape
    And I click "Set custom status"
    And I use the "Lunch" preset at noon
    And I click "Edit custom status"
    Then the status editor shows "Lunch"
    When I press Escape
    And I open my profile
    Then my status is "Away"

  Scenario: Do Not Disturb expires with a timed custom status
    Given the app is open
    When I click "Edit custom status"
    And I select "Do Not Disturb" for custom status availability
    And I save my custom status for one hour at noon
    And I open my profile
    Then Do Not Disturb ends at 13:00

  Scenario: A custom end time applies to both the status and Do Not Disturb
    Given the app is open
    And it is noon
    When I click "Edit custom status"
    And I select "Do Not Disturb" for custom status availability
    And I choose a custom end time
    Then I cannot save a status that ends in the past
    When I save my custom status until 13:37
    And I click "Edit custom status"
    Then my custom status expires at 13:37
    When I press Escape
    And I open my profile
    Then Do Not Disturb ends at 13:37

  Scenario: Do Not Disturb stays on with a custom status that does not clear
    Given the app is open
    When I open my profile
    And I choose "Away" in my profile
    And I click "Edit custom status"
    And I select "Do Not Disturb" for custom status availability
    And I change my status message from "On holiday" to "Back in January"
    And I open my profile
    Then my profile shows "Until changed"

  Scenario: A preset without availability respects the selected Do Not Disturb
    Given the app is open
    When I click "Edit custom status"
    And I add a one-hour "Lunch" preset
    And I select "Do Not Disturb" for custom status availability
    And I use the "Lunch" preset at noon
    And I open my profile
    Then Do Not Disturb ends at 13:00

  Scenario: A timed Do Not Disturb fits in the narrow profile menu
    Given the app is open
    And it is noon
    When I set the window width to 320
    And I open my profile
    And I choose "Do Not Disturb" in my profile
    And I choose "1 hour" in my profile
    And I open my profile
    Then Do Not Disturb ends at 13:00
