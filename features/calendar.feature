Feature: Calendar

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
