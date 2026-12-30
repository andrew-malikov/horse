Feature: Work across chat spaces

  Scenario: Each space keeps its reading position and shares the conversation draft
    Given a direct message has 1000 earlier messages
    When I show the "Channels" list
    And I open the channel "alice"
    And I scroll to the oldest message
    And I write a draft and revisit Alice in Recent
    Then the Channels deck still shows the oldest message and the shared draft

  Scenario: Navigating and rearranging a large deck
    Given the app has 500 channels
    Then the list stays in place while I reveal and rearrange distant channels

  Scenario: Pending meetings stay below the list and only a joined call adds a mode
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    Then the pending meeting stays below the list across spaces
    When I connect to "Release planning"
    And I show the "Meeting" list
    And I hang up in the meeting
    Then I am back in Chat without a Meeting mode

  Scenario: Waiting for a conference does not enable Meeting
    Given the conference stalls
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    Then the meeting is waiting for admission
    And I am back in Chat without a Meeting mode

  Scenario: A thread keeps its own width after a reload
    Given the app is open
    When I set the window width to 1500
    And I widen the first thread by dragging its divider
    And I reload the app
    Then the first pane is still wider than its neighbor
    And I can restore equal widths with a double-click

  Scenario: Resize a thread without a mouse
    Given the app is open
    When I set the window width to 1500
    Then I can widen the first thread with the keyboard and reset it with Enter

  Scenario: Channel widths survive switching spaces
    Given the app is open
    When I set the window width to 1500
    And I show the "Channels" list
    And I widen the first channel by dragging its divider
    And I show the "Guest" list
    And I show the "Channels" list
    Then the first pane is still wider than its neighbor

  Scenario: Email widths survive switching modes
    Given I am connected to ChatZone
    When I set the window width to 1500
    And I show the "Email" list
    And I connect my work inbox
    And I widen the first email by dragging its divider
    And I show the "Spaces" list
    And I show the "Email" list
    Then the first pane is still wider than its neighbor
