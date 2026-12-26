Feature: Command palette context menus

  Scenario: Copy a username without leaving search
    Given the app is open
    When I press Shift twice
    And I type "@alice" in the command palette and press Tab
    And I choose "Copy username" from the palette menu for "Alice Liddell"
    Then the clipboard has "@alice"
    And the search input contains "@alice"

  Scenario: Select saved messages across pages from the menu
    Given the app is open
    When I press Shift twice
    And I run the command "Saved"
    And I choose "Select" from the palette menu for "Anyone looked at why"
    And I load more saved messages
    And I choose "Select" from the palette menu for "Feels odd at first"
    And I choose "Unsave (2)" from the palette menu for "Anyone looked at why"
    Then Saved is empty

  Scenario: Discard a draft from the palette
    Given the app is open
    When I open the thread "Anyone looked at why"
    And I draft the reply "First note"
    And I press Shift twice
    And I run the command "Drafts"
    And I choose "Discard draft" from the palette menu for "First note"
    Then Drafts is empty

  Scenario: Open a frequent thread from another channel
    Given the app is open
    When I open the thread "Thread list on the right"
    And I show the "Channels" list
    And I open the channel "agents"
    Then the conversation is titled "~agents"
    When I press Shift twice
    And I choose "Open thread" from the palette menu for "Thread list on the right"
    Then the conversation is titled "~design"
