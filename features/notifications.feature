Feature: Notification center

  Scenario: Muting all notifications preserves the sound choice
    Given the app is open
    When I open the thread "Anyone looked at why"
    And I click "Notifications"
    And I click "Mute notification sounds"
    And I click "Mute all notifications"
    And I reload the app
    And I open the thread "Anyone looked at why"
    And Dave mentions me in the design thread
    And I click "Notifications, muted"
    Then the notification center is empty
    When I click "Unmute all notifications"
    And I press Escape
    And Dave mentions me in the design thread
    And I click "Notifications, new activity"
    Then Dave's notification shows the emoji
    When I click "Unmute notification sounds"
    And I press Escape
    Then the notification bell has no new activity

  Scenario: Follow a mention to its message
    Given the app is open
    When I open the thread "Anyone looked at why"
    And Dave mentions me in the design thread
    And I click "Notifications, new activity"
    Then Dave's notification shows the emoji
    When I click "Dave mentioned you"
    Then the message "Feels odd at first" has focus

  Scenario: Open a new meeting from the notification center
    Given the clock starts at 10:29
    And the app is open
    And "Release planning" is on today's calendar
    When the window regains focus
    And I open today's meeting badge
    And I dismiss today's meetings
    And another meeting "Design review" is added today
    And a minute passes in chat
    And I click "Notifications, new activity"
    And I click "Meeting scheduled Design review"
    Then "Design review" appears in the week and daily timeline

  Scenario: Configure picture-in-picture before joining a meeting
    Given the app is open
    When I open the thread "Anyone looked at why"
    And I click "Picture-in-picture"
    And I show the "Calendar" list
    Then the daily timeline is in view
    And picture-in-picture is disabled
    When I click "Settings"
    Then I see the settings "Appearance"

  Scenario: Notification history remembers new activity, viewing and clearing
    Given the app is open
    When I open the thread "Anyone looked at why"
    And Dave mentions me in the design thread
    And I reload the app
    And I click "Notifications, new activity"
    Then Dave's notification shows the emoji
    When I click "Dave mentioned you"
    Then the message "Feels odd at first" has focus
    When I reload the app
    Then the notification bell has no new activity
    When I click "Notifications"
    And I click "Clear all"
    And I reload the app
    And I click "Notifications"
    Then the notification center is empty

  Scenario: Undo clearing restores the history without a new alert
    Given the app is open
    When I open the thread "Anyone looked at why"
    And Dave mentions me in the design thread
    And I click "Notifications, new activity"
    And I click "Clear all"
    Then the notification center is empty
    When I click "Undo clear"
    And I reload the app
    Then the notification bell has no new activity
    When I click "Notifications"
    Then Dave's notification shows the emoji
