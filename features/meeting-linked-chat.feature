Feature: Meeting chat linked to a ChatZone thread

  Scenario: A temporary refresh failure does not disconnect meeting chat
    Given the conversation has a MeetZone post and a pasted meeting link
    And the meeting has a linked thread that fails to load once
    When I prepare to join "Release planning"
    And I connect to "Release planning"
    And I open the full meeting
    Then the meeting reports the refresh failure and recovers the linked replies
