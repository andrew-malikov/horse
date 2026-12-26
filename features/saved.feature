Feature: Saved messages

  Scenario: Saving a reply separately from its thread
    Given the app is open
    When I open the thread "Anyone looked at why"
    And I click the thread header button "Unsave thread"
    And I choose "Save message" on "Looks like the integration tests"
    Then the thread header has an "Save thread" button
    When I press Shift twice
    And I run the command "Saved"
    And I unsave "Looks like the integration tests" from Saved
    And I press Escape
    And I press Escape
    And I click the thread header button "Save thread"
    Then the thread header has an "Unsave thread" button
    When I press Shift twice
    And I run the command "Saved"
    And I load more saved messages
    Then the saved messages show "Anyone looked at why" before "Feels odd at first"

  Scenario: Removing several saved messages across pages
    Given the app is open
    When I open the thread "Anyone looked at why"
    And I press Shift twice
    And I run the command "Saved"
    And I load more saved messages
    And I Shift-click "Feels odd at first" in Saved
    And I choose "Unsave (2)" from the palette menu for "Feels odd at first"
    Then Saved is empty
    When I press Escape
    And I press Escape
    Then the thread header has an "Save thread" button

  Scenario: Escape leaves Saved open after cancelling a selection
    Given the app is open
    When I press Shift twice
    And I run the command "Saved"
    And I Shift-click "Anyone looked at why" in Saved
    And I press Escape
    And I open the saved message "Anyone looked at why"
    Then the conversation is titled "~town-square"

  Scenario: An older saved reply opens at the original message
    Given the app is open
    When I press Shift twice
    And I run the command "Saved"
    And I load more saved messages
    Then the saved messages show "Anyone looked at why the nightly build is flaky?" before "Feels odd at first"
    When I open the saved message "Feels odd at first"
    Then the message "Feels odd at first" has focus

  Scenario: Searching saved messages beyond the first page
    Given the app is open
    When I press Shift twice
    And I run the command "Saved" with the keyboard
    And I filter the collection by "Feels odd"
    And I open the saved message "Feels odd at first"
    Then the message "Feels odd at first" has focus

  Scenario: Saving a thread from a neighboring pane
    Given the app is open
    When I set the window width to 2200
    And I open the thread "Thread list on the right"
    And I show more threads in the "Guest" space
    And I open the thread "Who's writing the release notes"
    Then I can see all three conversation panes
    When I click "Save thread" in the pane titled "Thread list on the right"
    Then the pane titled "Thread list on the right" offers "Unsave thread"
    And the pane titled "Who's writing the release notes" offers "Save thread"
