Feature: Conversation pane menus
  Scenario: Saving and settling a neighboring thread leaves the current pane active
    Given the app is open
    When I set the window width to 2200
    And I open the thread "Thread list on the right"
    And I show more threads in the "Guest" space
    And I open the thread "Who's writing the release notes"
    Then I can see all three conversation panes
    When I choose "Save thread" from the pane menu for "Thread list on the right"
    Then the pane titled "Thread list on the right" offers "Unsave thread"
    And the pane titled "Who's writing the release notes" is active
    When I choose "Settle" from the pane menu for "Thread list on the right"
    Then the pane "Thread list on the right" is closed
    And the pane titled "Who's writing the release notes" is active
    And the pane titled "Who's writing the release notes" offers "Save thread"

  Scenario: Copying the open channel's name
    Given the app is open
    When I set the window width to 1900
    And I show the "Channels" list
    And I open the channel "design"
    And I choose "Copy channel name" from the pane menu for "~design"
    Then the clipboard has "design"
