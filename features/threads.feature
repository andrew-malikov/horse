Feature: Read and reply in threads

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
    And I click "Select"
    And I select "Anyone looked at why" in Saved
    And I load more saved messages
    And I Shift-click "Feels odd at first" in Saved
    And I click "Unsave (2)"
    Then Saved is empty
    When I press Escape
    And I press Escape
    Then the thread header has an "Save thread" button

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

  Scenario: Discarding an attachment-only draft
    Given the app is open
    When I open the thread "Anyone looked at why"
    And I attach the file "notes.txt"
    And I press Shift twice
    And I run the command "Drafts"
    Then the only collection result contains "notes.txt"
    When I click "Discard draft"
    Then Drafts is empty
    When I press Escape
    And I press Escape
    Then the reply draft is empty

  Scenario: Finding and discarding drafts across searches
    Given the app is open
    When I open the thread "Anyone looked at why"
    And I draft the reply "First note"
    And I open the thread "Thread list on the right"
    And I draft the reply "Second note"
    And I press Shift twice
    And I run the command "Drafts"
    And I filter the collection by "First"
    Then the only collection result contains "First note"
    When I run the command "First note"
    Then the reply draft contains "First note"
    When I press Shift twice
    And I run the command "Drafts"
    And I click "Select"
    And I run the command "First note"
    And I filter the collection by "Second"
    And I run the command "Second note"
    And I click "Discard (2)"
    And I filter the collection by ""
    Then Drafts is empty
    When I press Escape
    And I press Escape
    Then the reply draft is empty

  Scenario: The sidebar switches to the channel list
    Given the app is open
    When I show the "Channels" list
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

  Scenario: Reopening the app resumes a thread
    Given the app is open
    When I open the thread "Thread list on the right"
    Then I see the message "Feels odd at first"
    When I reload the app
    Then I see the message "Feels odd at first"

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
    Then the "Spaces" tab reports "1 mention, 2 unread threads"
    And the "Channels" tab reports "2 mentions, 1 unread channel"
    When I show the "Channels" list
    And I open the channel "design"
    Then the "Channels" tab reports "1 mention, 1 unread channel"
    When I click "3 replies"
    Then the "Channels" tab reports ""
    And the "Spaces" tab reports "1 unread thread"

  Scenario: Muting a range of channels in reverse order
    Given the app is open
    When I show the "Channels" list
    And I click "Select"
    And I select the channel "agents"
    And I Shift-click the channel "town-square"
    And I click "Mute (3)"
    Then "town-square" has the channel status "Muted."
    And "design" has the channel status "Muted. 2 unread mentions"
    And "agents" has the channel status "Muted."
    And "alice" has the channel status ""
    When I click "Select"
    And I filter channels for "d"
    And I select the channel "design"
    And I Shift-click the channel "alice"
    And I unmute the selected channels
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
    And I click "Close thread"
    Then "design" has the channel status "Muted."
    When I run the channel action "Unmute channel" for "design"
    Then "design" has the channel status ""

  Scenario: Opening a thread shows its messages
    Given the app is open
    When I open the thread "Thread list on the right"
    Then I see the message "Feels odd at first"

  Scenario: Meeting links show a pre-join panel without connecting
    Given the conversation has a MeetZone post and a pasted meeting link
    When I copy the pasted meeting link
    And I prepare to join "Release planning"
    Then the meeting "Release planning" shows "~town-square" and "Anyone looked at why the nightly build is flaky?"
    When I open the meeting "Release planning" in the browser
    Then opening "Pasted meeting" keeps the meeting cards the same size
    When I dismiss the pending meeting "Pasted meeting"
    And I prepare to join "Pasted meeting"
    And I prepare to join "Release planning"
    When I reply "Meeting notes"
    And I start editing the message "Meeting notes"
    And I add a mention of "Alice Liddell" to the edit
    Then I can scroll horizontally between pending meetings
    And I can preview and dismiss a meeting without connecting
    When I open the thread "Thread list on the right"
    Then the meeting "Pasted meeting" shows "~town-square" and "Anyone looked at why the nightly build is flaky?"

  Scenario: A meeting link in a reply names the original post in its pending card
    Given the conversation has a MeetZone post and a pasted meeting link
    When I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    And I prepare to join "Release planning"
    Then the meeting "Release planning" shows "@alice" and "Can you look at my deploy script?"
    When I connect to "Release planning"
    And I open the full meeting
    And I minimize the meeting
    Then the composer shows the collapsed meeting
    And the thread sheet shows the original message "Can you look at my deploy script?"
    When I open the full meeting
    And I hang up in the meeting
    Then the meeting has ended in Horse

  Scenario: A minimized meeting shows the speaker and opens unread chat
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    Then I can adjust the meeting volume while Alice speaks
    And I can toggle my microphone and camera from the suggestion
    When I open the unread meeting chat
    Then the meeting chat opens with a browser link in the call controls

  Scenario: Selecting Meetings opens the active call
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    Then the composer shows the collapsed meeting
    When I show the "Meetings" list
    Then I can use chat alongside the full meeting
    When I show the "Channels" list
    And I show the "Meetings" list
    Then the full meeting still has its previous state

  Scenario: Moderate guest requests while the meeting is collapsed
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    Then the composer shows the collapsed meeting
    When guests request to join the meeting
    Then I can admit one guest and deny another

  Scenario: Invite a teammate and create a breakout room in an empty meeting
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    And I open the full meeting
    Then I can invite someone when the other participant leaves
    And I can create a breakout room

  Scenario: Fix blocked camera access before joining
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    Then I can retry the camera preview after allowing access

  Scenario: Recover from a disconnected microphone
    Given the conversation has a MeetZone post and a pasted meeting link
    And my saved microphone is disconnected
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    And I open the full meeting
    Then I can recover from the missing microphone by choosing the default

  Scenario: Meeting devices and picture-in-picture survive a reload
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    And I choose a microphone before joining and disable picture-in-picture
    And I connect to "Release planning"
    And I open the full meeting
    And I adjust my devices during the call
    Then my meeting preferences are restored after reloading

  Scenario: Focus mode keeps the speaker or shared screen on stage
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    And I open the full meeting
    Then I can focus on the speaker and shared screen with other videos in the sidebar

  Scenario: Manage the meeting from Horse
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    And I open the full meeting
    Then I can raise my hand, react and send a meeting message
    And I get instructions when screen recording is blocked
    And I can share and stop sharing my screen
    And I can switch layouts and control recording and summaries

  Scenario: A running meeting moves between the composer and page history
    Given the conversation has a MeetZone post and a pasted meeting link
    When I draft the reply "Notes to keep"
    And I prepare to join "Release planning"
    And I connect with my camera on to "Release planning"
    Then the composer shows the collapsed meeting
    When I expand the meeting suggestion
    Then the meeting suggestion lists "Alice Liddell"
    When I open the full meeting
    Then I can see the meeting connection info
    When I mark the full meeting as open
    And I click the thread header button "Go back"
    Then the composer shows the collapsed meeting
    And the reply draft contains "Notes to keep"
    And forward restores the same full meeting
    When I hang up in the meeting
    Then the meeting has ended in Horse
    And the reply draft contains "Notes to keep"

  Scenario: The floating meeting shows my camera while I share my screen
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    And I connect with my camera on to "Release planning"
    And I open the full meeting
    Then I can share and stop sharing from the floating camera preview

  Scenario: The floating meeting follows the speaker while Horse is in the background
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    Then the composer shows the collapsed meeting
    And the floating meeting shows a shared screen, chat and reactions before returning to the speaker

  Scenario: Closing Horse leaves all connected meetings
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    Then only "Release planning" is still connected
    And I prepare to join "Pasted meeting"
    And I connect to "Pasted meeting"
    Then I am in both "Release planning" and "Pasted meeting"
    When I open the full meeting "Pasted meeting"
    Then the Meetings sidebar offers only "Release planning" alongside the call
    When I open the full meeting "Release planning"
    Then the Meetings sidebar offers only "Pasted meeting" alongside the call
    And closing Horse disconnects both meetings

  Scenario: Two meetings stay connected while switching between them
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    Then only "Release planning" appears in picture-in-picture
    When I open the full meeting "Release planning"
    And I mark the full meeting as open
    And I minimize the meeting
    And I prepare to join "Pasted meeting"
    And I connect to "Pasted meeting"
    Then I am in both "Release planning" and "Pasted meeting"
    And only "Release planning" appears in picture-in-picture
    When I pin the meeting "Pasted meeting"
    Then only "Pasted meeting" appears in picture-in-picture
    When I pin the meeting "Release planning"
    And I open the full meeting "Pasted meeting"
    And I minimize the meeting
    Then only "Pasted meeting" appears in picture-in-picture
    When I open the full meeting "Pasted meeting"
    And I hang up in the meeting
    Then only "Release planning" is still connected
    And only "Release planning" appears in picture-in-picture
    When I open the full meeting "Release planning"
    Then the full meeting still has its previous state

  Scenario: A refused meeting connection shows the error without opening the room
    Given MeetZone refuses the pasted meeting once
    When I prepare to join "Pasted meeting"
    And I connect to "Pasted meeting"
    And I expand the meeting suggestion
    Then the meeting suggests retrying "This meeting is unavailable."
    When I click "Retry connection"
    Then the meeting suggestion lists "Alice Liddell"

  Scenario Outline: A meeting that closes before joining stays in the composer
    Given <failure>
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    Then the composer shows a meeting connection failure
    When I expand the meeting suggestion
    Then the meeting suggests retrying "<message>"

    Examples:
      | failure                                   | message                                              |
      | MeetZone closes the room before joining    | MeetZone closed the meeting before you joined.       |
      | MeetZone signaling fails before joining   | Horse could not connect to MeetZone’s signaling server. |

  Scenario: A stalled conference offers a retry
    Given the conference stalls
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    And the conference times out
    And I expand the meeting suggestion
    Then the meeting suggests retrying "MeetZone took too long to respond."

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
    When I open the thread "Thread list on the right"
    And I open the thread "Thread list on the right"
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

  Scenario: A new message brings a conversation back to the latest message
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
    Then following "Design reply" and going back restores its position

  Scenario: Jumping to the first unread reply finds the boundary across pages
    Given the app is open
    And the window is short
    When I open the thread "Thread list on the right"
    And I click "Jump to first unread"
    Then the message "Feels odd at first" has focus
    And the new messages start at "Feels odd at first"

  Scenario: Older threads load on request
    Given the app is open
    Then the "Guest" space shows "2+" items
    When I show more threads in the "Guest" space
    Then the "Guest" space shows "3" items
    When I open the thread "Who's writing the release notes"
    Then I see the message "On it, 14 PRs merged so far."

  Scenario: Moving a thread files it under its space
    Given the app is open
    When I open the thread "Thread list on the right"
    And I press Shift twice
    Then the command bar excludes "Move to Imbox"
    When I run the command "Move" with the keyboard
    Then the move picker shows "From Guest"
    And the command bar excludes "Guest"
    When I run the command "Imbox" with the keyboard
    Then the "Guest" space does not list the thread "Thread list on the right"
    And the "Guest" space shows "1+" items
    And the "Imbox" space lists the thread "Thread list on the right"
    And the "Imbox" space shows "1" items

  Scenario: Moving multiple threads together
    Given the app is open
    When I click "Select"
    And I show more threads in the "Guest" space
    And I select "release notes" in Spaces
    And I click "Cancel"
    And I click "Select"
    And I select "Thread list on the right" in Spaces
    And I select "Anyone looked at why" in Spaces
    And I click "Move (2)"
    And I choose the destination space "Imbox"
    Then the "Guest" space lists the thread "release notes"
    And the "Imbox" space lists the thread "Thread list on the right"
    And the "Imbox" space lists the thread "Anyone looked at why"

  Scenario: Running a bot button
    Given the app is open
    When I open the thread "Anyone looked at why"
    And I click "🔄 Retry build"
    Then I see the message "Build queued"

  Scenario: Opening the channel from a thread title
    Given the app is open
    When I open the thread "Thread list on the right"
    And I click the thread header button "~design"
    Then I see the message "Thread list on the right"
    And I do not see the message "Feels odd at first"
    When I click "Go back"
    Then I see the message "Feels odd at first"

  Scenario: Dragging a thread onto a space files it there
    Given the app is open
    When I drag the thread "Thread list on the right" to the "Imbox" space
    Then the "Guest" space does not list the thread "Thread list on the right"
    And the "Imbox" space lists the thread "Thread list on the right"

  Scenario: A new space takes threads
    Given the app is open
    When I add the space "Later"
    And I open the thread "Thread list on the right"
    And I press Shift twice
    And I run the command "Move"
    And I run the command "Later"
    Then the "Later" space lists the thread "Thread list on the right"

  Scenario: Empty spaces hide on request
    Given the app is open
    Then I see the space "Imbox"
    When I choose "Hide empty spaces" in the spaces menu
    Then I do not see the space "Imbox"
    And I see the space "Guest"
    When I choose "Hide empty spaces" in the spaces menu
    Then I see the space "Imbox"

  Scenario: A hidden space shows again from the spaces menu
    Given the app is open
    When I hide the "Imbox" space
    Then I do not see the space "Imbox"
    When I choose "Imbox" in the spaces menu
    Then I see the space "Imbox"

  Scenario: Returning to a channel I messaged from Spaces
    Given the app is open
    When I show the "Channels" list
    And I open the channel "ci-bot"
    Then I see the message "Nightly build failed"
    When I reply "Investigating"
    Then I see the message "Investigating"
    When I open the channel "alice"
    And I show the "Spaces" list
    Then the "Recent channels" space lists "ci-bot"
    When I open "ci-bot" from the "Recent channels" space
    Then I see the message "Nightly build failed"

  Scenario: Renaming a space
    Given the app is open
    When I rename the "Imbox" space to "Chores"
    Then I see the space "Chores"
    And I do not see the space "Imbox"

  Scenario: Deleting a space sends its threads to Guest
    Given the app is open
    When I drag the thread "Thread list on the right" to the "Imbox" space
    And I delete the "Imbox" space
    Then I do not see the space "Imbox"
    And the "Guest" space lists the thread "Thread list on the right"

  Scenario: Opening a person shows our direct messages
    Given the app is open
    When I show the "Channels" list
    And I open the channel "alice"
    Then I see the message "Lunch today?"
    And I do not see the message "deploy-fix"

  Scenario: Starting a thread on a channel message with no replies
    Given the app is open
    When I show the "Channels" list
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
    When I show the "Channels" list
    And I open the channel "alice"
    And I reply "On my way"
    And I reply "Where should we meet?"
    And I start a thread from the message menu on "Where should we meet?"
    Then the thread sheet shows the original message "Where should we meet?"
    When I reply "By the entrance?"
    Then the replies show the message "By the entrance?"

  Scenario: Saving a thread from a neighboring pane
    Given the app is open
    When I set the window width to 1900
    And I open the thread "Thread list on the right"
    And I show more threads in the "Guest" space
    And I open the thread "Who's writing the release notes"
    Then I can see all three conversation panes
    When I click "Save thread" in the pane titled "Thread list on the right"
    Then the pane titled "Thread list on the right" offers "Unsave thread"
    And the pane titled "Who's writing the release notes" offers "Save thread"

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
    When I set the window width to 1100
    Then only the conversation containing "deploy-fix" is open
    When I set the window width to 1700
    Then the channel draft "Channel draft" is beside the thread containing "deploy-fix"

  Scenario: Widening a window while reading replies keeps the thread open
    Given the app is open
    When I show the "Channels" list
    And I open the channel "alice"
    And I draft the reply "Channel draft"
    And I click "2 replies"
    Then the thread sheet shows the original message "Can you look at my deploy script?"
    When I set the window width to 1700
    Then the channel draft "Channel draft" is beside the thread containing "deploy-fix"

  Scenario: Track a thread from a channel
    Given the app is open
    When I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    And I click "Add to space"
    And I choose the destination space "Imbox"
    And I show the "Spaces" list
    Then the "Imbox" space lists the thread "Can you look at my deploy script?"

  Scenario: Replies to a direct message open in a bottom sheet
    Given the app is open
    When I show the "Channels" list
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

  Scenario: Opening and closing the agent panel on a joined code block
    Given a direct message has consecutive replies by the same author
    When I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    Then the code in the message "deploy-fix" is labelled "text"
    When I copy the code in the message "deploy-fix"
    Then the clipboard has "deploy-fix"
    When I hover over the thread reply box
    Then the joined reply "deploy-fix" hides its message menu button
    When I hover over the text "deploy-fix"
    Then the joined reply "deploy-fix" shows its message menu button
    When I open the agent panel from the message menu on "deploy-fix"
    Then the agent input in "deploy-fix" has focus
    When I click "Close agent panel"
    Then focus returns to the message menu on "deploy-fix"

  Scenario: Sending from the sheet posts inside the thread and keeps the channel draft
    Given the first reply fails
    When I show the "Channels" list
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
    When I show the "Channels" list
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

  Scenario: Writing to a person posts in our direct messages
    Given the app is open
    When I show the "Channels" list
    And I open the channel "alice"
    And I reply "On my way"
    Then I see the message "On my way"

  Scenario: A thread exclusion survives switching automatic settling off and on
    Given the app is open
    When I open the thread "Thread list on the right"
    And I click the thread header button "Disable auto-settling for this thread"
    And I click "Auto-settle after 30 days"
    And I click "Auto-settle after 30 days"
    Then the thread header has an "Allow auto-settling after 30 days" button

  Scenario: Copy a link to a specific reply
    Given the app is open
    When I open the thread "Thread list on the right"
    And I copy the link to the message "Feels odd at first"
    Then the clipboard has "https://mock.example.com/team/pl/ffffffffffffffffffffffffff"

  Scenario: Channel rules work without AI providers
    Given the app is open without providers
    Then I can edit channel rules without AI controls

  Scenario: A settled thread waits in the settled list
    Given the app is open
    When I open the thread "Thread list on the right"
    And I press Shift twice
    And I run the command "Settle"
    Then I do not see the thread "Thread list on the right"
    When I show the settled threads
    Then I see the thread "Thread list on the right"
    And the "Guest" space shows "1" items

  Scenario: Scrolling halfway up loads older replies without moving the visible messages
    Given the app is open
    And the window is short
    When I open the thread "Thread list on the right"
    Then I see the message "Release checklist"
    And I do not see the message "Thread list on the right"
    And scrolling halfway up loads "Thread list on the right" without moving "Release checklist"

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

  Scenario: A collapsed space hides its threads but keeps counting them
    Given the app is open
    When I collapse the "Guest" space
    Then I do not see the thread "Thread list on the right"
    And the "Guest" space shows "2+" items
    And the "Guest" space has 2 unread threads

  Scenario: Older messages load at the top of the conversation
    Given the app is open
    Then I see the message "Anyone looked at why the nightly build is flaky?"

  Scenario: My reactions come first even when others are more popular
    Given the app is open
    When I toggle the reaction "eyes" on "I checked the last 10 runs"
    Then the first reaction on "I checked the last 10 runs" is mine with emoji "eyes"
    When I toggle the reaction "eyes" on "I checked the last 10 runs"
    Then the first reaction on "I checked the last 10 runs" is from others with emoji "tada"

  Scenario: A message shows its files and reactions
    Given the app is open
    Then the message "I checked the last 10 runs" shows the image "failures.png"
    And the message "I checked the last 10 runs" shows the file "nightly.log"
    And the message "I checked the last 10 runs" has 2 "👍" reactions

  Scenario: A message previews a bare link inline and a labeled link on hover or focus
    Given the app is open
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
    When I click "thread unavailable"
    Then the unavailable thread's copy button briefly shows a crying face
    When I click "thread unavailable"
    Then the message "Same race as before" previews "@mira" on one line saying "Available again"
    When I copy the message link for "@mira" in "Same race as before"
    Then the clipboard has "https://mock.example.com/team/pl/ddddddddddddddddddddddddddd?from=thread#reply"

  Scenario: Hovering a message's reactions summarizes who reacted
    Given the app is open
    Then hovering the reactions on "I checked the last 10 runs" lists "🎉 alice, bob, dave +2 more"
    And hovering the reactions on "I checked the last 10 runs" lists "👍 alice, bob"

  Scenario: Reacting in an expanded thread and removing the reaction
    Given a direct message has consecutive replies by the same author
    When I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    And I add the reaction "tada" from the message menu on "deploy-fix"
    Then the message "deploy-fix" has 1 "🎉" reactions
    When I toggle the reaction "tada" on "deploy-fix"
    Then the message "deploy-fix" has no "tada" reaction

  Scenario: Link a specific thread reply while drafting
    Given the app is open
    When I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    And I draft the reply "Checking now"
    And I reply with a link to "deploy-fix"
    Then the thread reply box has focus
    And the link to "deploy-fix" precedes "Checking now" in the draft

  Scenario: Browsing the reaction grid and adding a custom emoji
    Given the app is open
    When I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    And I pick the custom reaction "ship_it" for "deploy-fix"
    Then "deploy-fix" shows the custom reaction "ship_it"
    And "ship_it" comes first when I reopen reactions on "deploy-fix"

  Scenario: Editing and deleting my own post in a direct message
    Given a direct message has 40 earlier messages
    When I show the "Channels" list
    And I open the channel "alice"
    And I reply "I am on my way"
    And I draft the reply "Bring the keys"
    And I start editing the message "I am on my way"
    Then I can jump to the original message "I am on my way"
    When I change the message to "I will be there in five"
    And I add a mention of "Alice Liddell" to the edit
    And I save the edit with Enter
    Then I see the message "I will be there in five @alice"
    And the reply draft contains "Bring the keys"
    When I delete the message "I will be there in five"
    Then I do not see the message "I will be there in five"

  Scenario: Cancelling an edit keeps the thread sheet open and restores its draft
    Given the app is open
    When I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    And I reply "I can review it"
    And I draft the reply "Tomorrow also works"
    And I start editing the message "I can review it"
    And I change the message to "I cannot review it"
    And I cancel the edit with Escape
    Then the replies show the message "I can review it"
    And the reply draft contains "Tomorrow also works"

  Scenario: A draft and attachment survive reloading
    Given the app is open
    When I open the thread "Anyone looked at why"
    And I draft the reply "Take a look at this"
    And I attach the image "screenshot.png"
    Then the reply box shows the image "screenshot.png"
    When I reload the app
    And I open the thread "Anyone looked at why"
    Then the reply draft contains "Take a look at this"
    And the reply box shows the image "screenshot.png"
    When I send the reply
    Then I see the message "Take a look at this"
    When I reload the app
    And I open the thread "Anyone looked at why"
    Then the reply draft is empty

  Scenario: Downloading an attachment reports where it was saved
    Given the app is open
    When I download "nightly.log"
    Then I see "nightly.log" was saved to Downloads

  Scenario: A long attachment name fits in the channel pane
    Given a channel post has a long attachment name
    When I show the "Channels" list
    And I open the channel "design"
    Then I can download the attachment without scrolling the channel sideways

  Scenario: Expanding different files in one reply
    Given the app is open
    When I attach a GIF, a video and a long log
    And I reply "See the recording"
    Then I can expand the animation, play the recording and read the end of the log

  Scenario: Copy an image from a message or its full-size viewer
    Given the app is open
    Then I can copy the image "failures.png" to the clipboard
    When I open the image "failures.png"
    Then I can copy the image "failures.png" to the clipboard

  Scenario: Opening an image shows it full size
    Given the app is open
    When I open the image "failures.png"
    Then I see the image "failures.png" full size

  Scenario: An image preview folds away under its name
    Given the app is open
    When I toggle the image "failures.png"
    Then I do not see the image "failures.png"
    When I toggle the image "failures.png"
    Then the message "I checked the last 10 runs" shows the image "failures.png"

  Scenario: Attaching an image sends it along with the reply
    Given the app is open
    When I attach the image "screenshot.png"
    Then the reply box shows the image "screenshot.png"
    When I reply "See attached"
    Then the message "See attached" shows the image "screenshot.png"

  Scenario: Pasting text and a screenshot into a reply
    Given the app is open
    When I paste the text "See attached" into the reply
    Then the reply draft contains "See attached"
    When I paste a screenshot into the reply
    Then the reply box shows the image "image.png"
    And the reply draft contains "See attached"
    When I send the reply
    Then the message "See attached" shows the image "image.png"

  Scenario: Images sent one by one can be scrolled side by side
    Given the app is open
    When I send the wide image "first.svg" as a reply
    And I send the wide image "second.svg" as a reply
    Then I can scroll from "first.svg" to "second.svg" in one row
    When I open the image "second.svg"
    Then I see the image "second.svg" full size

  Scenario: Images attached to one post can be scrolled side by side
    Given the app is open
    When I attach the wide images "first.svg" and "second.svg"
    And I send the reply
    Then I can scroll from "first.svg" to "second.svg" in one row

  Scenario: Files alone make a reply, without the ones removed
    Given the app is open
    When I attach the file "notes.txt"
    And I attach the image "screenshot.png"
    And I remove the attachment "screenshot.png"
    And I send the reply
    Then the conversation shows the file "notes.txt"
    And the conversation does not show the image "screenshot.png"

  Scenario: Replace a reply draft with Ctrl+A
    Given the app is open
    When I draft the reply "first draft"
    And I select the whole reply with Ctrl+A and type "second draft"
    Then the reply draft contains "second draft"

  Scenario: Custom emoji in a draft from typing and picker search
    Given the app is open
    When I type "Go :ship_i" in a reply and pick "ship_it"
    Then the reply draft contains "Go :ship_it:"
    When I click "Pick emoji"
    And I search the emoji picker for "ship_i" and pick "ship_it"
    Then the reply draft contains "Go :ship_it: :ship_it:"

  Scenario: Typing an emoji's name suggests it
    Given the app is open
    When I type "Ship it :tad" in a reply and pick "tada"
    And I send the reply
    Then I see the message "Ship it 🎉"
    When I open the thread "Thread list on the right"
    And I open the emoji picker and type ":smile" in the reply
    Then the emoji results show "smile" and exclude "100"
    When I pick "tada" from my emoji favorites
    Then the reply draft contains "🎉"

  Scenario: Formatting and the emoji picker compose a Markdown reply
    Given the app is open
    When I make "Ship it" bold in the reply box
    And I add the emoji "tada" at the end of the reply
    And I send the reply
    Then the message "Ship it 🎉" shows "Ship it" in bold
    And the reply has no send later control

  Scenario: Pasting and dropping files keeps the text and sends each file once
    Given the app is open
    When I draft the reply "Two documents"
    And I paste the file "notes.txt" into the reply
    And I drop the file "changes.txt" into the reply
    Then the reply draft contains "Two documents"
    When I send the reply
    Then the conversation shows the file "notes.txt"
    And the conversation shows the file "changes.txt"

  Scenario: A failed send keeps the draft and attachments with their thread
    Given the first reply is delayed
    When I open the thread "Anyone looked at why"
    And I attach the image "screenshot.png"
    And I reply "Please retry"
    And I open the thread "Thread list on the right"
    And the delayed reply fails
    Then the reply draft is empty
    And the composer has no send error
    When I draft the reply "Unrelated draft"
    And I open the thread "Anyone looked at why"
    Then I see the send error "Temporarily offline"
    And the reply draft contains "Please retry"
    And the reply box shows the image "screenshot.png"
    When I click "Retry send"
    Then the message "Please retry" shows the image "screenshot.png"
    And the reply draft is empty
    When I open the thread "Thread list on the right"
    Then the reply draft contains "Unrelated draft"

  Scenario: A failed draft clear does not restore a sent message on return
    Given clearing the sent draft fails once
    When I open the thread "Anyone looked at why"
    And I reply "Already posted"
    Then I see the message "Already posted"
    And I see the send error "Couldn’t save this draft."
    When I open the thread "Thread list on the right"
    And I open the thread "Anyone looked at why"
    Then the reply draft is empty
    When I click "Retry saving"
    Then the composer has no send error
    And I see the message "Already posted"

  Scenario: Spaces previews the newest reply below the root
    Given the app is open
    Then the thread "Anyone looked at why" previews "Nice, can you open a PR?"
    When I open the thread "Anyone looked at why"
    And I reply "The fix is ready"
    Then the thread "Anyone looked at why" previews "The fix is ready"

  Scenario: Marking a thread reply urgent
    Given the app is open
    When I open the thread "Anyone looked at why"
    And I click "Message importance"
    And I click "Urgent"
    And I press Escape
    And I reply "Please investigate"
    Then the message "Please investigate" shows "Urgent" in bold

  Scenario: Scheduling queues a reply without posting it immediately
    Given Mattermost supports scheduling
    When I schedule the reply "Tomorrow's update"
    Then I see the scheduling confirmation
    And the reply draft is empty

  Scenario: Only people get avatars in mentions
    Given the app is open
    When I reply "Can @Alice and @release_team take a look?"
    Then the mention "@Alice" shows a profile picture
    And the mention "@release_team" has no avatar

  Scenario: Clicking a mention shows who it is
    Given the app is open
    Then I see the status "Holidays December 7-13th" on a message from "carol"
    When I click the mention "@carol"
    Then the card for "@carol" shows "Carol Danvers"
    And the card for "@carol" shows "On vacation"
    And the card for "@carol" shows "Status until"
    And the card for "@carol" shows "QA Engineer"
    And the card for "@carol" shows "carol@example.com"
    And the card for "@carol" shows "GMT+3"
    And the card for "@carol" shows the status emoji "pepe-dance"
    When I copy the handle from the card
    Then the clipboard has "@carol"
    When I copy the email from the card
    Then the clipboard has "carol@example.com"

  Scenario: Clicking a name shows who posted
    Given the app is open
    When I click the name "alice"
    Then the card for "@alice" shows "Alice Liddell"

  Scenario: Clicking a group mention opens the group card
    Given the app is open
    When I reply "Can @release_team take a look?"
    And I click the mention "@release_team"
    Then the card for "@release_team" shows "Release Team"
    And the card for "@release_team" shows "2 members"
    And the card for "@release_team" shows "Alice Liddell"
    When I copy the handle from the card
    Then the clipboard has "@release_team"

  Scenario: A bot's inline code handle leads to the duty team
    Given the app is open
    When I reply "No open questions for `@release_duty`"
    And I click the mention "@release_duty"
    Then the card for "@release_duty" shows "Weekday coverage"
    And the card for "@release_duty" shows "Managed by Opszone"
    When I open the main group
    Then the card for "@release_team" shows "2 members"

  Scenario: A code block shows its language and copies its code
    Given the app is open
    When I open the thread "Thread list on the right"
    Then the code in the message "Here's the layout" is labelled "ts"
    When I copy the code in the message "Here's the layout"
    Then the clipboard has "const layout = { list: \"right\""

  Scenario: Soft wrap fits a long code line
    Given the app is open
    When I open the thread "Thread list on the right"
    And I turn on soft wrap in the message "Here's the layout"
    Then the code in the message "Here's the layout" fits without scrolling

  Scenario: A short channel message with a tall attachment folds as one message
    Given a channel post has a tall attachment
    When I show the "Channels" list
    And I open the channel "design"
    Then the message "Build report" is folded
    When I click "Show more"
    Then the message "Build report" is unfolded
    When I click "Show less"
    Then the message "Build report" is folded

  Scenario: A long message folds until expanded
    Given the app is open
    When I open the thread "Thread list on the right"
    Then the message "Release checklist" is folded
    When I click "Show more"
    Then the message "Release checklist" is unfolded

  Scenario: A reply appears in the open thread
    Given the app is open
    When I reply "Ship it"
    Then I see the message "Ship it"

  Scenario: Completing a group handle after an underscore
    Given the app is open
    When I complete "@release_d" in a reply
    Then I see the message "@release_duty"

  Scenario: Mentioning someone sends their username
    Given the app is open
    When I mention "Alice Liddell" in a reply
    Then I see the message "@alice"

  Scenario: Asking the agent about a message answers below it, not in the thread
    Given the app is open
    When I ask the agent "Is this fixed?" about the message "Nice, can you open a PR?"
    Then the agent answers below that message
    And the thread still has 6 messages

  Scenario: Following up keeps the conversation with the agent
    Given the app is open
    When I ask the agent "Is this fixed?" about the message "Nice, can you open a PR?"
    And I follow up with "Who fixed it?"
    Then the agent conversation shows "Is this fixed?" and "Who fixed it?"

  Scenario: Collapsing and expanding the agent conversation
    Given the app is open
    When I ask the agent "Is this fixed?" about the message "Nice, can you open a PR?"
    And I toggle the agent conversation
    Then I do not see the agent conversation
    When I toggle the agent conversation
    Then the agent conversation shows "Is this fixed?"

  Scenario: Retrying a failed first page with empty spaces hidden
    Given the first Guest request fails with empty spaces hidden
    When I click "Couldn’t load threads. Retry"
    Then the "Guest" space lists the thread "Thread list on the right"

  Scenario: Hidden destinations stay available in Move and rules
    Given the app is open
    When I hide the "Imbox" space
    And I open the thread "Thread list on the right"
    And I press Shift twice
    And I run the command "Move"
    Then the move picker shows "Imbox (hidden)"
    When I run the command "Imbox (hidden)"
    And I open space rules
    And I route mentions in "alice" to "Imbox (hidden)"

  Scenario: Prioritizing overlapping space rules
    Given the app is open
    When I open space rules
    And I route mentions in "alice" to "Guest"
    And I route mentions in "alice, ci-bot" to "Imbox"
    Then rule 1 takes priority for "alice"
    When I move the second rule up and save
    And I reload the app
    And I open space rules
    Then the first rule routes "alice, ci-bot" to "Imbox"

  Scenario: Escape dismisses one layer at a time in a thread
    Given a direct message has consecutive replies by the same author
    When I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    And I open the agent panel from the message menu on "deploy-fix"
    Then the agent input in "deploy-fix" has focus
    When I press Escape
    Then focus returns to the message menu on "deploy-fix"
    When I click "Pick emoji"
    And I dismiss the emoji picker with Escape
    Then the thread reply box has focus
    When I dismiss mention suggestions with Escape
    Then the thread reply box has focus
    When I press Escape
    Then focus returns to "2 replies"

  Scenario: Clipboard failure is announced beside the code
    Given the app is open
    When I open the thread "Thread list on the right"
    And the clipboard rejects writes
    And I copy the code in the message "Here's the layout"
    Then the code copy status is "Copy failed"

  Scenario: Rearranging spaces survives a reload
    Given the app is open
    When I drag the space "Guest" onto "Imbox"
    Then the space "Guest" appears above "Imbox"
    When I reload the app
    Then the space "Guest" appears above "Imbox"
    When I move the space "Guest" down
    Then the space "Imbox" appears above "Guest"

  Scenario: Pausing AI routing keeps the space and model choices
    Given the app is open
    When I include "Imbox" in AI routing for "Incoming requests"
    And I press Shift twice
    And I run the command "Settings"
    And I click "Providers"
    And I select the routing model "sonnet" for "Claude"
    And I toggle AI routing
    And I reload the app
    Then AI routing is enabled
    When I toggle AI routing
    And I reload the app
    Then AI routing is disabled
    And "Imbox" still accepts AI routing for "Incoming requests"
    When I press Shift twice
    And I run the command "Settings"
    And I click "Providers"
    Then the routing model is "sonnet" for "Claude"

  Scenario: Typing appears in each open conversation
    Given the app is open
    When I set the window width to 1900
    And I open the thread "Anyone looked at why"
    And I open the thread "Thread list on the right"
    And Alice is typing in the build thread and Dave in the design thread
    Then the composer in "Anyone looked at why" shows "Alice is typing…"
    And the composer in "Thread list on the right" shows "Dave is typing…"

  Scenario: Picture-in-picture stops showing a frozen video
    Given the picture-in-picture source sends just one frame
    Then the video gives way to the speaker initials
