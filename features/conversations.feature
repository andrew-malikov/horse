Feature: Navigate conversations and read message history

  Scenario: Page history goes back and forward across threads, channels, and message links
    Given the app is open
    Then the "Go back" button is disabled
    And the "Go forward" button is disabled
    When I follow the message link "Design reply"
    Then the message "Feels odd at first" has focus
    When I click "Go back"
    Then I see the message "Anyone looked at why the nightly build is flaky?"
    And the "Go back" button is disabled
    When I click "Go forward"
    Then the message "Feels odd at first" has focus
    When I click "Go back"
    And I follow the message link "Design channel"
    Then I see the message "Thread list on the right"
    And the "Go forward" button is disabled
    When I click "3 replies"
    And I refocus the open conversation
    Then I see the message "Feels odd at first"
    When I click "Go back"
    Then I see the message "Thread list on the right"
    And I do not see the message "Feels odd at first"
    When I click "Go forward"
    Then I see the message "Feels odd at first"
    And the "Go forward" button is disabled

  Scenario: Back restores the reading position after following a message link
    Given the app is open
    And I see the message "Anyone looked at why the nightly build is flaky?"
    And the window is short
    Then following "Design reply" and going back restores its position

  Scenario: Reading a large conversation keeps only a window of messages mounted
    Given a direct message has 1000 earlier messages
    When I show the "Channels" list
    And I open the channel "alice"
    Then I can scroll through the entire history without mounting every message

  Scenario: Reversing a fast scroll past tall messages keeps the reading position
    Given a direct message has a mix of short and tall messages
    When I show the "Channels" list
    And I open the channel "alice"
    Then visible messages follow my scroll through bursts and pauses

  Scenario: Incoming messages leave the reader in history
    Given a direct message has 1000 earlier messages
    When I show the "Channels" list
    And I open the channel "alice"
    And I scroll to the oldest message
    And Alice sends "One more thing"
    Then the message "Earlier message 0" is in view
    When I scroll to the newest message
    Then the message "One more thing" is in view
    When Alice sends "All done"
    Then the message "All done" is in view

  Scenario: Sending a reply brings a conversation back to the latest message
    Given a direct message has 1000 earlier messages
    When I show the "Channels" list
    And I open the channel "alice"
    And I scroll to the oldest message
    And I reply "On my way"
    Then the message "On my way" is in view

  Scenario: Back restores the reading position in a direct message
    Given a direct message has 40 earlier messages
    When I show the "Channels" list
    And I open the channel "alice"
    And I scroll to the oldest message
    Then following "Design reply" and going back restores its position

  Scenario: Jumping to the first unread reply finds the boundary across pages
    Given the app is open
    And the window is short
    When I open the thread "Thread list on the right"
    And I click "Jump to first unread" in the active conversation
    Then the message "Feels odd at first" has focus
    And the new messages start at "Feels odd at first"

  Scenario: Wide windows keep a channel beside its thread
    Given the app is open
    When I show the "Channels" list
    And I open the channel "alice"
    And I draft the reply "Channel draft"
    And I set the window width to 1700
    And I click "2 replies"
    Then the channel draft "Channel draft" is beside the thread containing "deploy-fix"
    When I scroll left through the conversations
    Then the conversation containing "Anyone looked at why" is in view
    When I set the window width to 900
    Then only the conversation containing "deploy-fix" is open
    When I set the window width to 1700
    Then the channel draft "Channel draft" is beside the thread containing "deploy-fix"

  Scenario: Widening a window while reading replies keeps the thread open
    Given the app is open
    When I set the window width to 900
    And I show the "Channels" list
    And I open the channel "alice"
    And I draft the reply "Channel draft"
    And I click "2 replies"
    Then the thread sheet shows the original message "Can you look at my deploy script?"
    When I set the window width to 1700
    Then the channel draft "Channel draft" is beside the thread containing "deploy-fix"

  Scenario: Replies to a direct message open in the channel pane
    Given the app is open
    When I set the window width to 900
    And I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    Then the thread sheet shows the original message "Can you look at my deploy script?"
    And the replies show the message "deploy-fix"
    And only the thread reply box is visible
    When I show the "Spaces" list
    Then only the thread reply box is visible
    When I dismiss the thread with Escape
    Then focus returns to "2 replies"
    And only the channel reply box is visible

  Scenario: Sending from the sheet posts inside the thread and keeps the channel draft
    Given the first reply fails
    When I set the window width to 900
    And I show the "Channels" list
    And I open the channel "alice"
    Then the reply destination includes "@alice"
    When I draft the reply "A separate channel message"
    And I click "2 replies"
    Then the reply destination includes "Can you look at my deploy script?"
    And the reply draft is empty
    When I reply "I can review it"
    Then I see the send error "Temporarily offline"
    And the reply draft contains "I can review it"
    When I click "Retry send"
    Then the replies show the message "I can review it"
    When I click "Close thread"
    Then I do not see the message "I can review it"
    And the reply draft contains "A separate channel message"

  Scenario: Reconnecting keeps the thread sheet open and preserves its draft
    Given a direct message is edited and receives a reply while Horse is offline
    When I set the window width to 900
    And I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    And I draft the reply "I can review it"
    And Horse reconnects
    Then the thread sheet shows the original message "Review my deployment script"
    And the replies show the message "The deployment is ready"
    And the replies show the message "deploy-fix"
    And the reply draft contains "I can review it"
    When I click "Close thread"
    And I click "3 replies"
    Then the reply draft contains "I can review it"

  Scenario: Scrolling halfway up loads older replies without moving the visible messages
    Given the app is open
    And the window is short
    When I open the thread "Thread list on the right"
    Then I see the message "Release checklist"
    And I do not see the message "Thread list on the right"
    And scrolling halfway up loads "Thread list on the right" without moving "Release checklist"

  Scenario: Older messages load at the top of the conversation
    Given the app is open
    Then I see the message "Anyone looked at why the nightly build is flaky?"

  Scenario: Typing appears in each open conversation
    Given the app is open
    When I set the window width to 1900
    And I open the thread "Anyone looked at why"
    And I open the thread "Thread list on the right"
    And Alice is typing in the build thread and Dave in the design thread
    Then the composer in "Anyone looked at why" shows "Alice is typing…"
    And the composer in "Thread list on the right" shows "Dave is typing…"
