Feature: Work email

  Scenario: Return to a conversation after switching between work tools
    Given I am connected to ChatZone
    When I open the thread "Anyone looked at why"
    And I show the "Calendar" list
    And I show the "Email" list
    And I connect my work inbox
    Then I see the email preview "Here is the agenda."
    When I select the email "Design review"
    Then I see the email preview "Review the new designs."
    When I show the "Spaces" list
    Then I see the message "Looks like the integration tests"

  Scenario: Other Mattermost accounts have no work mailbox
    Given the app is open
    Then the work email mode is unavailable
