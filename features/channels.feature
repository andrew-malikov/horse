Feature: Browse and organize channels

  Scenario: The sidebar switches to the channel list
    Given the app is open
    When I show the "Channels" list
    Then I see the channel "design"

  Scenario: Muted channels stay in Mentioned until the last thread mention is read
    Given the app is open
    When I show the "Channels" list
    And I run the channel action "Mute channel" for "design"
    Then "design" has the channel status "Muted. 2 unread mentions"
    When I click "Unmuted channels and mentions"
    And I reload the app
    And I show the "Channels" list
    Then the first channel category is "Mentioned"
    And "design" has the channel status "Muted. 2 unread mentions"
    When I filter channels for "design-team"
    Then the first channel category is "Mentioned"
    And I see the channel "design"
    When I clear the channel filter
    And I open the channel "design"
    Then "design" has the channel status "Muted. 1 unread mention"
    When I click "3 replies"
    And I click "Go back"
    Then the first channel category is "Channels"
    And I do not see the channel "design"
    When I click "Unmuted channels and mentions"
    And I reload the app
    And I show the "Channels" list
    Then I see the channel "design"

  Scenario: Rearranging channels survives a reload
    Given the app is open
    When I show the "Channels" list
    And I drag the channel "agents" above "town-square"
    Then "agents" appears before "town-square" in the channel list
    When I drag the channel "alice" above "town-square"
    And I reload the app
    And I show the "Channels" list
    Then "agents" appears before "alice" in the channel list
    And "alice" appears before "town-square" in the channel list

  Scenario: Channel details show identifiers behind a readable name
    Given the app is open
    When I show the "Channels" list
    And I filter channels for "design-team"
    And I run the channel action "Channel details" for "design"
    Then the sidebar shows channel ID "design" and URL name "design-team"
    And the channel header links "Board" to "https://example.com/board"

  Scenario: Referencing channel details while drafting in another conversation
    Given the app is open
    When I show the "Channels" list
    And I open the channel "alice"
    And I run the channel action "Channel details" for "design"
    And I draft the reply "I'll share the board"
    And I click "Select URL name"
    Then the selected channel text is "design-team"
    When I click "Back to channels"
    Then focus returns to "design actions"
    And the reply draft contains "I'll share the board"

  Scenario: Muting a person without channel details
    Given the app is open
    When I show the "Channels" list
    Then the context menu for "alice" offers mute without channel details

  Scenario: Reopening the app resumes a channel
    Given the app is open
    When I show the "Channels" list
    And I open the channel "design"
    Then I see the message "Thread list on the right"
    When I reload the app
    Then I see the message "Thread list on the right"

  Scenario: Moving a category persists across reloads
    Given the app is open
    When I show the "Channels" list
    And I drag the category "Direct Messages" above "Channels"
    Then the first channel category is "Direct Messages"
    When I reload the app
    And I show the "Channels" list
    Then the first channel category is "Direct Messages"

  Scenario: Mentioned and the original category collapse independently across reloads
    Given the app is open
    When I show the "Channels" list
    And I click "Unmuted channels and mentions"
    And I toggle the "Channels" category
    And I reload the app
    And I show the "Channels" list
    Then I do not see the channel "agents"
    And I see the channel "design"
    When I toggle the "Mentioned" category
    Then the "Mentioned" category is collapsed with 2 unread mentions
    And I do not see the channel "design"
    When I toggle the "Channels" category
    And I reload the app
    And I show the "Channels" list
    Then I see the channel "agents"
    And I do not see the channel "design"

  Scenario: An unmuted channel returns to its usual position after reading all mentions
    Given the app is open
    When I show the "Channels" list
    And I click "Unmuted channels and mentions"
    Then "design" appears before "town-square" in the channel list
    When I open the channel "design"
    And I click "3 replies"
    And I click "Go back"
    Then the first channel category is "Channels"
    And "town-square" appears before "design" in the channel list

  Scenario: Filtering finds channels in collapsed categories
    Given the app is open
    When I show the "Channels" list
    And I toggle the "Channels" category
    Then the "Channels" category is collapsed with 2 unread mentions
    When I filter channels for "  DES  "
    Then I see the channel "design"
    And I do not see the channel "agents"
    When I show the "Spaces" list
    And I show the "Channels" list
    Then I see the channel "design"
    And I do not see the channel "agents"
    When I filter channels for "no-such-channel"
    Then I see "No matching channels" in the channel list
    When I clear the channel filter
    Then the "Channels" category is collapsed with 2 unread mentions
    And I do not see the channel "design"

  Scenario: The sidebar totals follow reads across lists
    Given the app is open
    When I open the thread "Anyone looked at why"
    Then the spaces bar reports "1 mention, 2 unread threads"
    And the "Channels" tab reports "2 mentions, 1 unread channel"
    When I show the "Channels" list
    And I open the channel "design"
    Then the "Channels" tab reports "1 mention, 1 unread channel"
    When I click "3 replies"
    Then the "Channels" tab reports ""
    And the spaces bar reports "1 unread thread"

  Scenario: Right-clicking a selected channel controls the whole selection
    Given the app is open
    When I show the "Channels" list
    And I open the channel "agents"
    And I Shift-click the channel "design"
    And I deselect the channel "agents"
    And I select the channel "alice"
    And I right-click the channel "alice" and choose "Mute (2)"
    Then "design" has the channel status "Muted. 2 unread mentions"
    And "alice" has the channel status "Muted."
    And "agents" has the channel status ""

  Scenario: Escape returns to opening channels without changing the filter
    Given the app is open
    When I show the "Channels" list
    And I open the channel "agents"
    And I Shift-click the channel "town-square"
    And I filter channels for "design"
    And I press Escape
    Then I do not see the channel "agents"
    When I open the channel "design"
    Then the conversation is titled "~design"

  Scenario: Muting a range of channels in reverse order
    Given the app is open
    When I show the "Channels" list
    And I open the channel "agents"
    And I Shift-click the channel "town-square"
    And I right-click the channel "town-square" and choose "Mute (3)"
    Then "town-square" has the channel status "Muted."
    And "design" has the channel status "Muted. 2 unread mentions"
    And "agents" has the channel status "Muted."
    And "alice" has the channel status ""
    When I open the channel "alice"
    And I filter channels for "d"
    And I Shift-click the channel "design"
    And I right-click the channel "design" and choose "Unmute (2)"
    And I clear the channel filter
    Then "design" has the channel status "2 unread mentions"
    And "agents" has the channel status "Muted."

  Scenario: Muting a channel preserves its mention badge
    Given the app is open
    When I show the "Channels" list
    Then "design" has the channel status "2 unread mentions"
    When I run the channel action "Mute channel" for "design"
    Then "design" has the channel status "Muted. 2 unread mentions"
    When I open the channel "design"
    Then "design" has the channel status "Muted. 1 unread mention"
    When I click "3 replies"
    And I click "Go back"
    Then "design" has the channel status "Muted."
    When I run the channel action "Unmute channel" for "design"
    Then "design" has the channel status ""

  Scenario: Opening the channel from a thread title
    Given the app is open
    When I open the thread "Thread list on the right"
    And I click the thread header button "~design"
    Then I see the message "Thread list on the right"
    And I do not see the message "Feels odd at first"
    When I click "Go back"
    Then I see the message "Feels odd at first"

  Scenario: Opening a person shows our direct messages
    Given the app is open
    When I show the "Channels" list
    And I open the channel "alice"
    Then I see the message "Lunch today?"
    And I do not see the message "deploy-fix"

  Scenario: Writing to a person posts in our direct messages
    Given the app is open
    When I show the "Channels" list
    And I open the channel "alice"
    And I reply "On my way"
    Then I see the message "On my way"

  Scenario: Direct messages show the person's custom status
    Given the app is open
    When I press Shift twice
    And I type "@carol" in the command palette and press Tab
    And I open the search result "Carol Danvers" under "People"
    And I show the "Channels" list
    Then "carol" shows the status emoji "pepe-dance" for "Holidays December 7-13th" in the channel list

  Scenario: Channel resources stay accessible when switching to a wide layout
    Given the app is open
    When I set the window width to 900
    And I show the "Channels" list
    And I open the channel "design"
    Then the conversation title includes the link "Board" to "https://example.com/board"
    When I set the window width to 1600
    Then the conversation title includes the link "Board" to "https://example.com/board"

  Scenario: Reorder channel categories with the keyboard
    Given the app is open
    When I show the "Channels" list
    And I move the "Direct Messages" category up with the keyboard
    Then the first channel category is "Direct Messages"
    When I move the "Direct Messages" category down with the keyboard
    Then the first channel category is "Channels"
