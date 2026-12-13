Feature: Work email

  Scenario: Return to a conversation after switching between work tools
    Given I am connected to ChatZone
    When I open the thread "Anyone looked at why"
    And I show the "Calendar" list
    And I show the "Email" list
    Then I can open my work inbox in the browser
    When I show the "Spaces" list
    Then I see the message "Looks like the integration tests"

  Scenario: Other Mattermost accounts have no work mailbox
    Given the app is open
    Then the work email mode is unavailable
