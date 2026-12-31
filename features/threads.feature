Feature: Read and reply in threads

  Scenario: Reopening the app resumes a thread
    Given the app is open
    When I open the thread "Thread list on the right"
    Then I see the message "Feels odd at first"
    When I reload the app
    Then I see the message "Feels odd at first"

  Scenario: Opening a thread shows its messages
    Given the app is open
    When I open the thread "Thread list on the right"
    Then I see the message "Feels odd at first"

  Scenario: Older threads load on request
    Given the app is open
    Then the "Guest" space shows "2+" items
    When I show more threads in the "Guest" space
    Then the "Guest" space shows "3" items
    When I open the thread "Who's writing the release notes"
    Then I see the message "On it, 14 PRs merged so far."

  Scenario: Starting a thread on a channel message with no replies
    Given the app is open
    When I set the window width to 900
    And I show the "Channels" list
    And I open the channel "alice"
    And I click "Reply"
    Then the thread sheet shows the original message "Lunch today?"
    When I reply "How about noon?"
    Then the replies show the message "How about noon?"
    When I click "Close thread"
    Then I do not see the message "How about noon?"
    When I click "1 reply"
    Then the replies show the message "How about noon?"

  Scenario: Starting a thread from a grouped message
    Given the app is open
    When I set the window width to 900
    And I show the "Channels" list
    And I open the channel "alice"
    And I reply "On my way"
    And I reply "Where should we meet?"
    And I start a thread from the message menu on "Where should we meet?"
    Then the thread sheet shows the original message "Where should we meet?"
    When I reply "By the entrance?"
    Then the replies show the message "By the entrance?"

  Scenario: Track a thread from a channel
    Given the app is open
    When I set the window width to 900
    And I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    And I click "Add to space"
    And I choose the destination space "Imbox"
    And I show the "Spaces" list
    Then the "Imbox" space lists the thread "Can you look at my deploy script?"

  Scenario: A thread exclusion survives switching automatic settling off and on
    Given the app is open
    When I open the thread "Thread list on the right"
    And I click the thread header button "Disable auto-settling for this thread"
    And I click "Auto-settle after 30 days"
    And I click "Auto-settle after 30 days"
    Then the thread header has an "Allow auto-settling after 30 days" button

  Scenario: A settled thread waits in the settled list
    Given the app is open
    When I open the thread "Thread list on the right"
    And I press Shift twice
    And I run the command "Settle"
    Then I do not see the thread "Thread list on the right"
    When I show the settled threads
    Then I see the thread "Thread list on the right"
    And I see the thread "Anyone looked at why"
    And the "Guest" space shows "1+" items
    When I hide the settled threads
    Then I do not see the thread "Thread list on the right"
    And I see the thread "Anyone looked at why"

  Scenario: Opening a thread marks it read
    Given the app is open
    Then the "Guest" space has 2 unread threads
    When I open the thread "Thread list on the right"
    Then the "Guest" space has 1 unread thread
    And the new messages start at "Feels odd at first"
    When I open the thread "Anyone looked at why"
    And I open the thread "Thread list on the right"
    Then I see the message "Feels odd at first"
    And there is no new messages divider

  Scenario: A reply appears in the open thread
    Given the app is open
    When I reply "Ship it"
    Then I see the message "Ship it"

  Scenario: Accessing the message menu on a joined code block
    Given a direct message has consecutive replies by the same author
    When I set the window width to 900
    And I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    Then the code in the message "deploy-fix" is labelled "text"
    When I copy the code in the message "deploy-fix"
    Then the clipboard has "deploy-fix"
    When I hover over the thread reply box
    Then the joined reply "deploy-fix" hides its message menu button
    When I hover over the text "deploy-fix"
    Then the joined reply "deploy-fix" shows its message menu button

  Scenario: Escape dismisses one layer at a time in a thread
    Given a direct message has consecutive replies by the same author
    When I set the window width to 900
    And I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    When I click "Pick emoji" in the active conversation
    And I dismiss the emoji picker with Escape
    Then the thread reply box has focus
    When I dismiss mention suggestions with Escape
    Then the thread reply box has focus
    When I press Escape
    Then focus returns to "2 replies"
