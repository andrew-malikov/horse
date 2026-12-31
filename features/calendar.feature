Feature: Calendar

  Scenario: Keep the next meeting visible when the current one ends
    Given the clock starts at 10:29
    And the app is open
    And "Release planning" is on today's calendar
    And another meeting "Design review" is added today
    When I show the "Calendar" list
    Then "Release planning" appears in the agenda under "Today"
    When a minute passes
    Then "Release planning" is absent from the agenda
    And "Design review" appears in the agenda under "Today"
    When I toggle past meetings
    Then "Release planning" appears in the agenda under "Today"

  Scenario: Review an upcoming invitation and answer it without joining
    Given the day starts before the meeting
    And the app is open
    And "Release planning" is on today's calendar
    When I show the "Calendar" list
    Then the weekly grid shows my reply to "Release planning" as "No response"
    When I open "Release planning" in the agenda
    Then I see the invitation participants and their replies
    When I click "Tentative"
    Then my invitation response is "Tentative"
    And the weekly grid shows my reply to "Release planning" as "Tentative"
    When I press Escape
    Then the event "Release planning" is closed
    When I open "Release planning" on the weekly grid
    Then my invitation response is "Tentative"
    When I click "Accept"
    Then my invitation response is "Accepted"
    And the weekly grid shows my reply to "Release planning" as "Accepted"
    When I click "Decline"
    Then the weekly grid shows my reply to "Release planning" as "Declined"

  Scenario: Retry a declined occurrence without declining the series
    Given the day starts before the meeting
    And the app is open
    And "Release planning" is on today's calendar
    And the invitation repeats and the first reply will fail
    When I show the "Calendar" list
    And I open "Release planning" on the weekly grid
    And I click "Decline"
    And I click "This meeting"
    Then my invitation response failed
    And the weekly grid shows my reply to "Release planning" as "No response"
    When I click "This meeting"
    Then "Release planning" is absent from the agenda

  Scenario: Schedule a meeting from the weekly grid without an active call
    Given the day starts before the meeting
    And the app is open
    When I show the "Calendar" list
    And I choose "11:15" on Monday with the keyboard
    Then the scheduling popover focuses the title
    When I schedule "Design review" with "Alice Liddell"
    Then the Meetings sidebar confirms the scheduled time
    When I open "Design review" in the agenda
    Then the invitation shows a profile photo for "Alice Liddell"

  Scenario: Preview and schedule a series starting on the first selected weekday
    Given the day starts before the meeting
    And the app is open
    When I show the "Calendar" list
    And I choose "11:15" on Monday with the keyboard
    And I repeat on Wednesday and Friday for three meetings
    Then the series preview shows June 17, 19 and 24 at 11:15
    When I schedule the series as "Design sync"
    Then "Design sync" is scheduled on June 17, 19 and 24 only

  Scenario: Review a meeting and choose a free slot today
    Given the day starts before the meeting
    And the app is open
    And "Release planning" is on today's calendar
    When I show the "Calendar" list
    And I click "Next week"
    And I click "Today"
    And I open "Release planning" in the agenda
    Then I can join "Release planning" from its details
    When I choose "11:15" on Monday with the keyboard
    Then the scheduling popover starts at "11:15" and ends at "11:30"
    When I move the meeting start to "23:55"
    Then the scheduling popover starts at "23:55" and ends at "00:10"
    When I move the meeting end back one day
    Then the scheduler warns that the end precedes the start

  Scenario: Move and extend a meeting before sending invitations
    Given the day starts before the meeting
    And the app is open
    When I show the "Calendar" list
    And I schedule from the calendar toolbar
    And I move the proposed meeting half an hour later and extend it by a quarter hour
    Then the scheduling popover starts at "10:30" and ends at "11:15"
    When I schedule "Design review" with "Alice Liddell"
    And I open "Design review" in the agenda
    Then the invitation for "Design review" runs from "10:30" to "11:15"

  Scenario: Reopening the app resumes the calendar in the chosen week mode
    Given the app is open
    When I show the "Calendar" list
    And I choose "Work week"
    And I reload the app
    Then the calendar shows "Work week"
    When I choose "Whole week"
    And I reload the app
    Then the calendar shows "Whole week"

  Scenario: Cancelled meetings stay on the grid and off the agenda
    Given the app is open
    And "Release planning" is on today's calendar
    And today's meetings are cancelled
    When I show the "Calendar" list
    Then "Release planning" appears in the weekly grid
    And "Release planning" is absent from the agenda

  Scenario: Schedule a meeting in the selected week
    Given the day starts before the meeting
    And the app is open
    When I show the "Calendar" list
    And I click "Next week"
    And I schedule from the calendar toolbar
    Then the scheduling popover focuses the title
    When I close the scheduling popover
    And I click Monday at "10:30" on the weekly grid
    Then the scheduling popover is closed
    When I drag Monday from "10:30" to "11:15"
    Then the scheduling popover starts at "10:30" and ends at "11:15"
    When I schedule "Design review" with "Alice Liddell"
    Then "Design review" appears in the week and agenda
    When I click "Previous week"
    Then "Design review" appears in the agenda under "Monday"
    When I click "Next week"
    Then "Design review" appears in the week and agenda

  Scenario: Read an invitation across a month boundary without preparing to join
    Given today is Friday, January 1
    And the app is open
    And "Release planning" is on today's calendar
    When I show the "Calendar" list
    And I select "Thursday, December 31" in the monthly calendar
    Then "Release planning" appears in the agenda under "Today"
    When I open "Release planning" on the weekly grid
    Then "Release planning" appears in the week and agenda
    And I can expand and collapse the invitation for "Release planning"

  Scenario: Keep the selected meeting in view when two weeks become one
    Given today is Monday, May 31
    And the app is open
    And "Release review" is scheduled for Monday, June 7
    When I set the window width to 2000
    And I show the "Calendar" list
    And I choose "Work week"
    And I open "Release review" on the weekly grid
    And I press Escape
    Then the weekly grid includes "Monday, May 31"
    When I set the window width to 1200
    Then "Release review" appears in the week and agenda

  Scenario: A pending meeting sits below the agenda
    Given the day starts before the meeting
    And the app is open
    And "Release planning" is on today's calendar
    When I show the "Calendar" list
    And I open "Release planning" in the agenda
    And I prepare to join "Release planning" from its details
    Then the event "Release planning" is closed
    And the pending meeting appears below the agenda in the sidebar
    When I dismiss the pending meeting "Release planning"
    Then "Release planning" appears in the week and agenda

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
    Then "Pasted meeting" is absent from the agenda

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
    And a minute passes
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
    And a minute passes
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

  Scenario: Move and resize a recurring meeting before committing a single change
    Given the day starts before the meeting
    And the app is open
    And I organize "Planning" every Monday and the first reschedule will fail
    When I show the "Calendar" list
    And I drag "Planning" to Tuesday at "11:00"
    Then the proposed change defaults to this occurrence
    When I choose "Entire series"
    And I extend the proposed meeting by half an hour
    Then the series change is still pending for "11:00 – 12:00"
    When I click "Reschedule"
    Then the reschedule failed and the draft is still editable
    When I click "Reschedule"
    Then "Planning" appears in the agenda under "Tomorrow"
    And the weekly grid shows "Planning" on Tuesday at "11:00 – 12:00"
    When I click "Next week"
    Then the weekly grid shows "Planning" on Tuesday at "11:00 – 12:00"

  Scenario: Discard a reschedule without changing the invitation
    Given the day starts before the meeting
    And the app is open
    And I organize "Planning" every Monday and the first reschedule will fail
    When I show the "Calendar" list
    And I drag "Planning" to Tuesday at "11:00"
    And I extend the proposed meeting by half an hour
    And I press Escape
    Then the weekly grid shows "Planning" on Monday at "10:00 – 10:30"
    And no reschedule was submitted

  Scenario: Move a one-time meeting I created to another day
    Given the day starts before the meeting
    And the app is open
    When I show the "Calendar" list
    And I choose "10:00" on Monday with the keyboard
    And I schedule "Interview" with "Alice Liddell"
    And I drag "Interview" to Tuesday at "11:00"
    And I extend the proposed meeting by half an hour
    And I click "Reschedule"
    Then the weekly grid shows "Interview" on Tuesday at "11:00 – 11:45"
    When I open "Interview" in the agenda
    Then the invitation for "Interview" runs from "11:00" to "11:45"
    And the invitation shows a profile photo for "Alice Liddell"
