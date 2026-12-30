Feature: Join and manage meetings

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
    Then both pending meetings are accessible below the conversation list
    And I can preview and dismiss a meeting without connecting
    When I open the thread "Thread list on the right"
    Then the meeting "Pasted meeting" shows "~town-square" and "Anyone looked at why the nightly build is flaky?"

  Scenario: A meeting link in a reply names the original post in its pending card
    Given the conversation has a MeetZone post and a pasted meeting link
    When I set the window width to 900
    And I show the "Channels" list
    And I open the channel "alice"
    And I click "2 replies"
    And I prepare to join "Release planning"
    Then the meeting "Release planning" shows "@alice" and "Can you look at my deploy script?"
    When I connect to "Release planning"
    And I open the full meeting
    And I minimize the meeting
    Then the conversation list shows the collapsed meeting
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

  Scenario: Selecting Meeting opens the active call
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    Then the conversation list shows the collapsed meeting
    When I show the "Meeting" list
    Then I can use chat alongside the full meeting
    When I show the "Channels" list
    And I show the "Meeting" list
    Then the full meeting still has its previous state

  Scenario: Meeting chat stays available alongside the call controls in a narrow window
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    And I open the full meeting
    Then I can use chat alongside the full meeting
    When I set the window width to 390
    And I click "Raise hand"
    Then the full meeting still has its previous state
    When I click "Close meeting panels"
    And I click "Lower hand"
    And I click "Toggle Sidebar"
    Then the full meeting still has its previous state

  Scenario: Moderate guest requests while the meeting is collapsed
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    Then the conversation list shows the collapsed meeting
    When guests request to join the meeting
    Then I can admit one guest and deny another

  Scenario: Invite a teammate and create a breakout room in an empty meeting
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    And I open the full meeting
    Then I can invite someone when the other participant leaves
    And I can create a breakout room

  Scenario: Moving between rooms keeps each room’s messages and draft separate
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    And I open the full meeting
    Then I can move between rooms without taking my chat or draft with me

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

  Scenario: A running meeting moves between the conversation list and page history
    Given the conversation has a MeetZone post and a pasted meeting link
    When I draft the reply "Notes to keep"
    And I prepare to join "Release planning"
    And I connect with my camera on to "Release planning"
    Then the conversation list shows the collapsed meeting
    When I expand the meeting suggestion
    Then the meeting suggestion lists "Alice Liddell"
    When I open the full meeting
    Then I can see the meeting connection info
    When I mark the full meeting as open
    And I click "Go back"
    Then the meeting suggestion lists "Alice Liddell"
    And the reply draft contains "Notes to keep"
    And forward restores the same full meeting
    When I hang up in the meeting
    Then the meeting has ended in Horse
    And the reply draft contains "Notes to keep"

  Scenario: Inspect a participant and leave from picture-in-picture
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    And I open the full meeting
    Then I can inspect Alice from the participant list
    When I leave from picture-in-picture
    Then the meeting has ended in Horse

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
    Then the conversation list shows the collapsed meeting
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

  Scenario Outline: A meeting that closes before joining stays in the conversation list
    Given <failure>
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    Then the conversation list shows a meeting connection failure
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

  Scenario: Picture-in-picture stops showing a frozen video
    Given the picture-in-picture source sends just one frame
    Then the video gives way to the speaker initials

  Scenario: Expanded meeting details follow me to another thread
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    And I expand the meeting suggestion
    And five more people join the meeting
    And I open the thread "Thread list on the right"
    Then the meeting suggestion lists "Alice Liddell"
    And the meeting suggestion lists "+2"
