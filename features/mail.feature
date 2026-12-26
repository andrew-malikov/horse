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

  Scenario: Read formatted mail and compare recent messages
    Given I am connected to ChatZone
    When I show the "Email" list
    And I connect my work inbox
    Then I can follow the agenda link
    When I select the email "Design review"
    Then I can scroll back to the agenda and compare both emails

  Scenario: Load external logos only on request
    Given I am connected to ChatZone
    And the first email contains embedded and external logos
    When I show the "Email" list
    And I connect my work inbox
    Then only the embedded logo is shown until I load external images

  Scenario: Read a notification with a wide report
    Given I am connected to ChatZone
    And the first email contains an author and a wide report
    When I show the "Email" list
    And I connect my work inbox
    Then the author stays compact and I can scroll the report independently

  Scenario Outline: Prepare to join a meeting from <format> email
    Given I am connected to ChatZone
    And the first email contains a "<format>" meeting invitation
    When I show the "Email" list
    And I connect my work inbox
    And I open the meeting link in the email
    Then I can prepare to join the meeting in mail

    Examples:
      | format      |
      | linked HTML |
      | split HTML  |
      | bare HTML   |
      | plain text  |

  Scenario: Other Mattermost accounts have no work mailbox
    Given the app is open
    Then the work email mode is unavailable

  Scenario: Retry a temporary Exchange failure after switching modes
    Given I am connected to ChatZone
    When I show the "Email" list
    And I connect my work inbox
    And I select the email "Design review"
    Then I see the email preview "Review the new designs."
    When I show the "Spaces" list
    And Exchange returns 502 on the next inbox load
    And I show the "Email" list
    Then I can retry without signing in again
    And I see the email preview "Review the new designs."

  Scenario: New mail reaches the bell while reading chats
    Given I am connected to ChatZone with a running clock
    When I show the "Email" list
    And I connect my work inbox
    Then I see the email preview "Here is the agenda."
    When I show the "Spaces" list
    Then the notification bell has no new activity
    When a new email arrives and a minute passes
    And I open the new email notification
    Then I see the email preview "The budget is ready."

  Scenario: Opening mail clears only its unread dot and survives a refresh
    Given I am connected to ChatZone
    When I show the "Email" list
    And I connect my work inbox
    Then I see the email preview "Here is the agenda."
    And only "Design review" is unread
    When I select the email "Design review"
    Then the inbox has no unread emails
    When I show the "Spaces" list
    And I show the "Email" list
    Then I see the email preview "Review the new designs."
    And the inbox has no unread emails

  Scenario: Compare messages across a long inbox
    Given I am connected to ChatZone
    And my inbox has 50 long emails
    When I show the "Email" list
    And I connect my work inbox
    Then I can compare the first two emails without reading the second
    When I rearrange the last two emails and scroll down the last message
    And I show the "Spaces" list
    And I show the "Email" list
    Then my email order and reading position are restored
