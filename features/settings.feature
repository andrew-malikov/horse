Feature: Settings

  Scenario: An action shows its keyboard shortcut in the command bar
    Given the app is open
    When I press Shift twice
    Then the "Settings" command shows a shortcut containing ","
    When I press "Control+," in the command bar
    Then I can search settings

  Scenario: Double Shift opens settings through the palette
    Given the app is open
    When I press Shift twice
    And I run the command "Settings"
    Then I can search settings
    When I search settings for "runtime" and press Enter
    Then I see the settings "Providers"
    When I go back to the settings index
    Then I can search settings
    When I close settings
    And I click "Settings"
    Then I see the settings "Appearance"

  Scenario: A narrow workspace opens the searchable index
    Given the app is open
    When I open settings in a narrow window
    Then I can search settings
    When I search settings for "mentions" and press Enter
    Then I see the settings "Threads"
    When I press Escape in settings
    Then I can search settings

  Scenario: Choosing the light theme
    Given the app is open
    When I press Shift twice
    And I run the command "Settings"
    And I open the settings section "Appearance"
    And I choose the "Light" theme
    Then the app is light

  Scenario: Connecting to a Mattermost server
    Given the app is open
    When I press Shift twice
    And I run the command "Settings"
    And I connect to "https://chat.example.com" with the token "secret"
    And I reopen the settings
    Then the Mattermost server is "https://chat.example.com"

  Scenario: A rejected connection says why
    Given the server rejects the token
    When I press Shift twice
    And I run the command "Settings"
    And I connect to "https://chat.example.com" with the token "wrong"
    Then the settings say "Invalid token"

  Scenario: Without a server the app asks to connect
    Given Mattermost is not set up
    When I click "Open Settings"
    Then I see the settings "Mattermost"

  Scenario: Turning on debug logging
    Given the app is open
    When I press Shift twice
    And I run the command "Settings"
    And I turn on debug logging
    And I reopen the settings
    Then debug logging is on

  Scenario: Signing in through the server without a token
    Given Mattermost is not set up
    When I click "Open Settings"
    And I sign in through "https://chat.example.com"
    And I reopen the settings
    Then the Mattermost server is "https://chat.example.com"

  Scenario: A failed send leaves the signed-in account visible
    Given the first reply fails
    When I open the thread "Anyone looked at why"
    And I reply "Please retry"
    Then I see the send error "Temporarily offline"
    When I press Shift twice
    And I run the command "Settings"
    And I open the settings section "Mattermost"
    Then the connection settings show a signed-in account without errors
