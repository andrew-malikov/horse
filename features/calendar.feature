Feature: Calendar

  Scenario: Schedule a meeting from today’s timeline without an active call
    Given the app is open
    When I show the "Calendar" list
    And I click "Today's timeline"
    And I schedule from today's timeline
    Then the scheduling popover focuses the title
    When I schedule "Design review" with "Alice Liddell"
    Then the Meetings sidebar confirms the scheduled time

  Scenario: Review a meeting and choose a free slot today
    Given the app is open
    And "Release planning" is on today's calendar
    When I show the "Calendar" list
    And I click "Today's timeline"
    And I open "Release planning" on today's timeline
    Then I can join "Release planning" from its details
    When I choose "11:15" on today's timeline with the keyboard
    Then the scheduling popover starts at "11:15" and ends at "11:30"
    When I move the meeting start to "23:55"
    Then the scheduling popover starts at "23:55" and ends at "00:10"
    When I move the meeting end back one day
    Then the scheduler warns that the end precedes the start

  Scenario: Reopening the app resumes the calendar in the chosen week mode
    Given the app is open
    When I show the "Calendar" list
    And I choose "Work week"
    And I reload the app
    Then the calendar shows "Work week"
    When I choose "Whole week"
    And I reload the app
    Then the calendar shows "Whole week"

  Scenario: Cancelled meetings stay on the grid and out of the agenda
    Given the app is open
    And "Release planning" is on today's calendar
    And today's meetings are cancelled
    When I show the "Calendar" list
    Then "Release planning" appears in the weekly grid
    And the daily agenda has no meetings

  Scenario: Schedule a meeting in the selected week
    Given the app is open
    When I show the "Calendar" list
    And I click "Next week"
    And I click "Schedule a meeting"
    Then the scheduling popover focuses the title
    When I close the scheduling popover
    And I click Monday at "10:30" on the weekly grid
    Then the scheduling popover is closed
    When I drag Monday from "10:30" to "11:15"
    Then the scheduling popover starts at "10:30" and ends at "11:15"
    When I schedule "Design review" with "Alice Liddell"
    Then "Design review" appears in the week and daily agenda
    When I click "Previous week"
    Then the daily agenda has no meetings
    When I click "Next week"
    Then "Design review" appears in the week and daily agenda

  Scenario: Read the invitation without preparing to join
    Given the app is open
    And "Release planning" is on today's calendar
    When I show the "Calendar" list
    Then I can expand and collapse the invitation for "Release planning"

  Scenario: A pending meeting sits below the calendar agenda
    Given the app is open
    And "Release planning" is on today's calendar
    When I show the "Calendar" list
    And I prepare to join the meeting from the daily agenda
    Then the pending meeting appears below the daily agenda in the sidebar
    When I dismiss the pending meeting "Release planning"
    Then "Release planning" appears in the week and daily agenda

  Scenario: Drag up to schedule a quarter hour
    Given the app is open
    When I show the "Calendar" list
    And I drag Monday from "11:15" to "11:00"
    Then the scheduling popover starts at "11:00" and ends at "11:15"

  Scenario: Scroll through pending meetings in a short calendar sidebar
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Release planning"
    And I prepare to join "Pasted meeting"
    And I show the "Calendar" list
    Then I can scroll down to the earlier meeting without moving the agenda
    And the calendar remembers the size of pending meetings
    When I dismiss the pending meeting "Release planning"
    And I dismiss the pending meeting "Pasted meeting"
    Then the daily agenda has no meetings

  Scenario: Manage a joined meeting alongside a pending meeting on the calendar
    Given the conversation has a MeetZone post and a pasted meeting link
    When I prepare to join "Pasted meeting"
    And I prepare to join "Release planning"
    And I connect to "Release planning"
    And I show the "Calendar" list
    Then only "Release planning" is still connected
    When I expand the meeting suggestion
    Then the meeting suggestion lists "Alice Liddell"
    When I dismiss the pending meeting "Pasted meeting"
    And I open the full meeting
    And I hang up in the meeting
    Then the meeting has ended in Horse

  Scenario: Hide the badge when today's last meeting ends
    Given the clock starts at 10:29
    And the app is open
    And "Release planning" is on today's calendar
    When the window regains focus
    And I open today's meeting badge
    Then today's popover lists "Release planning" at "10:00 – 10:30"
    When I dismiss today's meetings
    And a minute passes in chat
    Then the meeting badge is hidden

  Scenario: Discover a new meeting without leaving chat
    Given the clock starts at 10:29
    And the app is open
    And "Release planning" is on today's calendar
    When the window regains focus
    And I open today's meeting badge
    Then today's popover lists "Release planning" at "10:00 – 10:30"
    When I dismiss today's meetings
    And another meeting "Design review" is added today
    And a minute passes in chat
    Then the header flags one new meeting
    When I open today's meeting badge
    Then today's popover lists "Design review" at "14:00 – 14:30"
    And today's popover hides "Release planning"
    When I toggle past meetings
    Then today's popover lists "Release planning" at "10:00 – 10:30"
    When I toggle past meetings
    Then today's popover hides "Release planning"
    When I dismiss today's meetings
    Then the header shows one meeting without a new meeting alert
    When I show the "Calendar" list
    Then the meeting badge is hidden
    When I show the "Channels" list
    Then the header shows one meeting without a new meeting alert
    When today's meetings are cancelled
    And the window regains focus
    Then the meeting badge is hidden
