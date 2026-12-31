Feature: Email and calendar context menus

  Scenario: Inspect an inbox row before opening and closing its email
    Given I am connected to ChatZone
    When I show the "Email" list
    And I connect my work inbox
    Then I see the email preview "Here is the agenda."
    When I click "Close Design review"
    Then the email "Design review" is closed
    And only "Design review" is unread
    When I use "Copy sender address" on the inbox row "Design review"
    Then the clipboard has "alice@ozon.ru"
    And only "Design review" is unread
    When I use "Open email" on the inbox row "Design review"
    Then I see the email preview "Review the new designs."
    And the inbox has no unread emails
    When I close "Design review" from its email header menu
    Then the email "Design review" is closed
    And I see the email preview "Here is the agenda."

  Scenario: Copy a meeting link without opening the event
    Given the day starts before the meeting
    And the app is open
    And "Release planning" is on today's calendar
    When I show the "Calendar" list
    And I use "Copy meeting link" on today's event "Release planning"
    Then the clipboard has "https://chatzone.o3t.ru/meet/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
    And the event "Release planning" is closed
    When I use "Open event" on today's event "Release planning"
    Then I can join "Release planning" from its details
