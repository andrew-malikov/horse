Feature: Search Mattermost from the command palette

  Scenario Outline: Tab searches the command text and opens the selected result
    Given the app is open
    When I press Shift twice
    And I type "<query>" in the command palette and press Tab
    Then the search input contains "<query>"
    When I open the search result "<result>" under "<group>"
    Then the conversation is titled "<title>"

    Examples:
      | query       | result                                                    | group    | title   |
      | design      | design                                                    | Channels | ~design |
      | @alice      | Alice Liddell                                             | People   | @alice  |
      | thread list | Thread list on the right, messages on the left. Thoughts? | Messages | ~design |
      | prime spot  | Feels odd at first, but the reading area gets the prime spot. | Messages | ~design |

  Scenario: Editing a search waits for typing to stop and ignores stale results
    When I refine a search while its first request is still running
    Then I see the results for the refined search
    And Escape returns me to the original command text

  Scenario: Search shows messages first and gives people and authors avatars
    Given the app is open
    When I press Shift twice
    And I type "a" in the command palette and press Tab
    Then the search groups are "Messages, Channels, People"
    And "Alice Liddell" has a search avatar under "People"
    And "Anyone looked at why the nightly build is flaky?" has a search avatar under "Messages"

  Scenario: A channel filter shows message snippets from that channel
    Given the app is open
    When I press Shift twice
    And I type "nightly in:town-square" in the command palette and press Tab
    Then the search groups are "Messages"
    And the search preview highlights "Nightly" in "Nightly build failed"

  Scenario: Complete a channel filter with the keyboard
    Given the app is open
    When I press Shift twice
    And I type "nightly :in" in the command palette and press Tab
    Then I see the filter suggestion "in:" under "Search filters"
    When I press "Tab" in the search input
    Then the search input contains "nightly in:"
    When I enter "nightly in:tow" in the search input
    Then I see the filter suggestion "town-square" under "Channel suggestions"
    When I press "Enter" in the search input
    Then the search input contains "nightly in:town-square "
    And the search groups are "Messages"

  Scenario: Complete author and date filters
    Given the app is open
    When I press Shift twice
    And I type "from:ali" in the command palette and press Tab
    Then I see the filter suggestion "Alice Liddell" under "People suggestions"
    When I press "Tab" in the search input
    Then the search input contains "from:alice "
    When I enter "from:alice on:" in the search input
    And I choose the filter suggestion "Today" under "Date suggestions"
    Then the search input contains a date after "from:alice on:"

  Scenario: Ctrl+A replaces text in both command inputs
    Given the app is open
    When I press Shift twice
    And I replace "settings" with "alice" using Ctrl+A in the command bar
    And I press "Tab" in the command bar
    Then the search input contains "alice"
    When I replace "alice" with "design" using Ctrl+A in the search bar
    Then the search input contains "design"

  Scenario: Limit search to people or channels
    Given the app is open
    When I press Shift twice
    And I type ":u" in the command palette and press Tab
    And I choose the filter suggestion ":user" under "Search filters"
    Then the search input contains ":user "
    When I enter ":user a" in the search input
    Then the search groups are "People"
    When I enter "a :channel" in the search input
    Then the search groups are "Channels"

  Scenario: Reopen a frequently visited thread from the command bar
    Given the app is open
    When I follow the message link "Design reply"
    Then the message "Feels odd at first" has focus
    When I open the thread "nightly build is flaky"
    And I open the thread "Thread list on the right"
    And I show the "Channels" list
    And I open the channel "agents"
    Then the conversation is titled "~agents"
    When I press Shift twice
    Then the most opened threads show "Thread list on the right" before "nightly build is flaky"
    When I reopen the thread containing "nightly build is flaky"
    Then the conversation is titled "~town-square"
    When I click "Go back"
    Then the conversation is titled "~agents"
    When I press Shift twice
    And I type "nightly" in the command palette and press Tab
    Then the search groups are "Messages"

  Scenario: Jump to a frequent thread by channel and message
    Given the app is open
    When I open the thread "Thread list on the right"
    And I open the thread "nightly build is flaky"
    Then the conversation is titled "~town-square"
    When I press Shift twice
    Then I can reopen "Thread list on the right" from the command bar
    When I type "~design thoughts" in the command palette and press Enter
    Then the conversation is titled "~design"

  Scenario: Retry most opened threads without leaving the command bar
    Given the first request for most opened threads fails
    When I open the thread "Thread list on the right"
    And I press Shift twice
    And I retry most opened threads with the keyboard
    Then I can reopen "Thread list on the right" from the command bar
