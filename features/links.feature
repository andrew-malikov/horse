Feature: Preview and follow message links

  Scenario: A message previews a bare link inline and a labeled link on hover or focus
    Given the app is open
    When I set the window width to 1700
    Then the message "Same race as before" previews "@erin" on one line saying "The db fixture teardown races"
    And "the fix" in "Same race as before" previews "Fixed by awaiting teardown" on hover or focus
    When I copy the message link for "@erin" in "Same race as before"
    Then the clipboard has "https://mock.example.com/team/pl/aaaaaaaaaaaaaaaaaaaaaaaaaa?from=thread"

  Scenario: A workspace channel link opens the channel in Horse
    Given the app is open
    When I follow the message link "Design channel"
    Then I see the message "Thread list on the right"
    And I do not see the message "Feels odd at first"

  Scenario: Move an already tracked thread from a link
    Given the app is open with the design thread outside the loaded sidebar lists
    When I follow the message link "Design reply"
    And I click the thread header button "Move to space"
    And I choose the destination space "Imbox"
    Then the "Imbox" space lists the thread "Thread list on the right"

  Scenario: Track a thread from a link to a reply
    Given the app is open with the design thread unfollowed
    When I follow the message link "Design reply"
    And I click the thread header button "Add to space"
    And I choose the destination space "Imbox"
    Then the "Imbox" space lists the thread "Thread list on the right"
    And the thread header has an "Settle" button
    When I reload the app
    Then the "Imbox" space lists the thread "Thread list on the right"

  Scenario Outline: A workspace thread or message link jumps to the linked post in Horse
    Given the app is open with the design thread outside the loaded sidebar lists
    When I follow the message link "<link>"
    Then the message "<post>" has focus
    And the thread header shows "~design" and "4 messages"
    When I click the thread header button "Settle"
    Then the thread header has an "Unsettle" button

    Examples:
      | link          | post                     |
      | Design thread | Thread list on the right |
      | Design reply  | Feels odd at first       |

  Scenario Outline: An unavailable thread link can be copied
    Given the app is open
    When I copy the message link for "<status>" in "Same race as before"
    Then the clipboard has "https://mock.example.com/team/pl/<id>?from=thread#reply"

    Examples:
      | status                  | id                          |
      | no access to the thread | cccccccccccccccccccccccccc  |
      | thread unavailable      | ddddddddddddddddddddddddddd |

  Scenario: Retrying an unavailable thread link can restore its preview
    Given an unavailable thread becomes available on the second retry
    When I set the window width to 1700
    And I click "thread unavailable"
    Then the unavailable thread's copy button briefly shows a crying face
    When I click "thread unavailable"
    Then the message "Same race as before" previews "@mira" on one line saying "Available again"
    When I copy the message link for "@mira" in "Same race as before"
    Then the clipboard has "https://mock.example.com/team/pl/ddddddddddddddddddddddddddd?from=thread#reply"
